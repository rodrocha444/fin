// worker/backups.ts — Backups JSON por usuário no R2
import { TABLES, BOOLEAN_COLUMNS } from './schema'
import type { Env } from './env'

const KEEP_LAST = 14

export async function buildUserBackup(db: D1Database, userId: string) {
  const data: Record<string, unknown[]> = {}
  for (const table of Object.keys(TABLES)) {
    const { results } = await db.prepare(`SELECT * FROM ${table} WHERE user_id = ?`).bind(userId).all<Record<string, unknown>>()
    const bools = BOOLEAN_COLUMNS[table] ?? []
    data[table] = results.map((r) => {
      const { user_id: _u, ...rest } = r
      for (const c of bools) if (rest[c] !== null && c in rest) rest[c] = rest[c] === 1
      return rest
    })
  }
  return {
    meta: { app: 'fin', exportedAt: new Date().toISOString(), source: 'cloudflare-d1', totalTables: Object.keys(TABLES).length },
    data,
  }
}

export async function saveBackup(env: Env, userId: string, label?: string): Promise<string> {
  const backup = await buildUserBackup(env.DB, userId)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const key = `backups/${userId}/${stamp}${label ? `-${label}` : ''}.json`
  await env.BACKUPS.put(key, JSON.stringify(backup), { httpMetadata: { contentType: 'application/json' } })
  await pruneBackups(env, userId)
  return key
}

export async function listBackups(env: Env, userId: string) {
  const list = await env.BACKUPS.list({ prefix: `backups/${userId}/` })
  return list.objects
    .map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString() }))
    .sort((a, b) => b.uploaded.localeCompare(a.uploaded))
}

async function pruneBackups(env: Env, userId: string) {
  const all = await listBackups(env, userId)
  const stale = all.slice(KEEP_LAST).map((b) => b.key)
  if (stale.length) await env.BACKUPS.delete(stale)
}

/** Cron: um backup por usuário que tenha dados */
export async function backupAllUsers(env: Env): Promise<void> {
  const { results } = await env.DB.prepare('SELECT DISTINCT user_id FROM accounts').all<{ user_id: string }>()
  for (const { user_id } of results) {
    try {
      await saveBackup(env, user_id, 'auto')
    } catch (err) {
      console.error('Falha no backup automático', user_id, err)
    }
  }
}
