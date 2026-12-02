// worker/backups.ts — Backups JSON por usuário no R2 (batch único D1 + rate-limit)
import { TABLES, BOOLEAN_COLUMNS } from './schema'
import type { Env } from './env'

const KEEP_LAST = 14
const MANUAL_BACKUP_COOLDOWN_MS = 60_000

export class BackupCooldownError extends Error {
  constructor(public retryAfterSeconds: number) {
    super(`Aguarde ${retryAfterSeconds}s antes de gerar outro backup manual.`)
  }
}

export async function buildUserBackup(db: D1Database, userId: string) {
  const tableNames = Object.keys(TABLES)
  // Executa todas as 11 consultas em 1 único round-trip D1 via db.batch()
  const batchResults = await db.batch<Record<string, unknown>>(
    tableNames.map((table) =>
      db.prepare(`SELECT * FROM ${table} WHERE "user_id" = ? AND "deleted_at" IS NULL`).bind(userId)
    )
  )

  const data: Record<string, unknown[]> = {}
  for (let i = 0; i < tableNames.length; i++) {
    const table = tableNames[i]
    const bools = BOOLEAN_COLUMNS[table] ?? []
    data[table] = batchResults[i].results.map((r) => {
      const { user_id: _u, ...rest } = r
      for (const c of bools) if (rest[c] !== null && c in rest) rest[c] = rest[c] === 1
      return rest
    })
  }

  return {
    meta: {
      app: 'fin',
      exportedAt: new Date().toISOString(),
      source: 'cloudflare-d1',
      totalTables: tableNames.length,
    },
    data,
  }
}

export async function saveBackup(env: Env, userId: string, label?: 'manual' | 'auto'): Promise<string> {
  const existing = await listBackups(env, userId)

  if (label === 'manual' && existing.length > 0) {
    const latestManual = existing.find((b) => b.key.endsWith('-manual.json'))
    if (latestManual) {
      const elapsed = Date.now() - new Date(latestManual.uploaded).getTime()
      if (elapsed >= 0 && elapsed < MANUAL_BACKUP_COOLDOWN_MS) {
        throw new BackupCooldownError(Math.ceil((MANUAL_BACKUP_COOLDOWN_MS - elapsed) / 1000))
      }
    }
  }

  const backup = await buildUserBackup(env.DB, userId)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const key = `backups/${userId}/${stamp}${label ? `-${label}` : ''}.json`
  await env.BACKUPS.put(key, JSON.stringify(backup), { httpMetadata: { contentType: 'application/json' } })

  // Prune aproveitando a listagem já carregada (+ 1 recém-inserido)
  const stale = existing.slice(Math.max(0, KEEP_LAST - 1)).map((b) => b.key)
  if (stale.length > 0) {
    await env.BACKUPS.delete(stale)
  }

  return key
}

export async function listBackups(env: Env, userId: string) {
  const list = await env.BACKUPS.list({ prefix: `backups/${userId}/` })
  return list.objects
    .map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString() }))
    .sort((a, b) => b.uploaded.localeCompare(a.uploaded))
}

/** Cron: um backup por usuário Pro ativo que tenha dados */
export async function backupAllUsers(env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT a.user_id
     FROM accounts a
     INNER JOIN subscriptions s ON s.user_id = a.user_id
     WHERE a.deleted_at IS NULL
       AND s.plan = 'pro'
       AND s.status IN ('active', 'trialing')
       AND (s.current_period_end IS NULL OR s.current_period_end > strftime('%Y-%m-%dT%H:%M:%fZ','now'))`
  ).all<{ user_id: string }>()
  for (const { user_id } of results) {
    try {
      await saveBackup(env, user_id, 'auto')
    } catch (err) {
      console.error('Falha no backup automático', user_id, err)
    }
  }
}
