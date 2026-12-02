// worker/backups.ts — Backups JSON por usuário no R2 (fila paginada incremental + anti-poison-pill)
import { TABLES, BOOLEAN_COLUMNS } from './schema'
import type { Env } from './env'

const KEEP_LAST = 14
const MANUAL_BACKUP_COOLDOWN_MS = 60_000
const DEFAULT_AUTO_BACKUP_BATCH_SIZE = 3
const MAX_AUTO_BACKUP_BATCH_SIZE = 50
const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000 // 24h entre snapshots automáticos do mesmo usuário
const FAILED_ATTEMPT_COOLDOWN_MS = 60 * 60 * 1000 // 1h de quarentena após falha/timeout (evita poison pill)

export class BackupCooldownError extends Error {
  constructor(public retryAfterSeconds: number) {
    super(`Aguarde ${retryAfterSeconds}s antes de gerar outro backup manual.`)
  }
}

function resolveBatchSize(raw?: string): number {
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_AUTO_BACKUP_BATCH_SIZE
  return Math.min(Math.floor(parsed), MAX_AUTO_BACKUP_BATCH_SIZE)
}

/**
 * Marca que o usuário alterou dados na nuvem para elegibilidade no próximo ciclo de backup automático.
 * Tolerante caso a migration 0006 ainda não tenha sido aplicada no ambiente local.
 */
export async function markUserDataChanged(
  db: D1Database,
  userId: string,
  changedAt = new Date().toISOString()
): Promise<void> {
  try {
    await db
      .prepare(
        `UPDATE subscriptions
         SET needs_backup = 1,
             last_data_change_at = CASE
               WHEN last_data_change_at IS NULL OR ? > last_data_change_at THEN ?
               ELSE last_data_change_at
             END,
             updated_at = ?
         WHERE user_id = ?`
      )
      .bind(changedAt, changedAt, changedAt, userId)
      .run()
  } catch (err) {
    console.warn('Falha ao registrar mutação para fila de backup:', err)
  }
}

async function markBackupCompleted(
  db: D1Database,
  userId: string,
  snapshotStartedAt: string,
  completedAt = new Date().toISOString()
): Promise<void> {
  try {
    await db
      .prepare(
        `UPDATE subscriptions
         SET last_backup_at = ?,
             last_backup_attempt_at = ?,
             needs_backup = CASE
               WHEN last_data_change_at IS NOT NULL AND last_data_change_at > ? THEN 1
               ELSE 0
             END,
             updated_at = ?
         WHERE user_id = ?`
      )
      .bind(snapshotStartedAt, completedAt, snapshotStartedAt, completedAt, userId)
      .run()
  } catch (err) {
    console.warn('Falha ao atualizar status pós-backup:', err)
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

  const snapshotStartedAt = new Date().toISOString()
  const backup = await buildUserBackup(env.DB, userId)
  const stamp = snapshotStartedAt.replace(/[:.]/g, '-')
  const key = `backups/${userId}/${stamp}${label ? `-${label}` : ''}.json`
  await env.BACKUPS.put(key, JSON.stringify(backup), { httpMetadata: { contentType: 'application/json' } })

  // Prune aproveitando a listagem já carregada (+ 1 recém-inserido)
  const stale = existing.slice(Math.max(0, KEEP_LAST - 1)).map((b) => b.key)
  if (stale.length > 0) {
    await env.BACKUPS.delete(stale)
  }

  await markBackupCompleted(env.DB, userId, snapshotStartedAt)
  return key
}

export async function listBackups(env: Env, userId: string) {
  const list = await env.BACKUPS.list({ prefix: `backups/${userId}/` })
  return list.objects
    .map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString() }))
    .sort((a, b) => b.uploaded.localeCompare(a.uploaded))
}

/**
 * Cron paginado (a cada 5 min):
 * - Seleciona apenas assinantes Pro ativos que alteraram dados desde o último backup (needs_backup = 1)
 * - Respeita janela mínima de 24h entre backups automáticos do mesmo usuário
 * - Estampa last_backup_attempt_at ANTES do snapshot (quarentena de 1h em falha/estouro de CPU — anti-poison-pill)
 * - Processa fatias pequenas (default: 3/execução = até 864 usuários/dia no Workers Free)
 */
export async function backupAllUsers(env: Env): Promise<void> {
  const batchSize = resolveBatchSize(env.BACKUP_BATCH_SIZE)
  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()
  const minBackupBeforeIso = new Date(nowMs - AUTO_BACKUP_INTERVAL_MS).toISOString()
  const minAttemptBeforeIso = new Date(nowMs - FAILED_ATTEMPT_COOLDOWN_MS).toISOString()

  let candidates: { user_id: string }[] = []
  try {
    const { results } = await env.DB.prepare(
      `SELECT s.user_id
       FROM subscriptions s
       WHERE s.needs_backup = 1
         AND s.plan = 'pro'
         AND s.status IN ('active', 'trialing')
         AND (s.current_period_end IS NULL OR s.current_period_end > ?)
         AND (s.last_backup_at IS NULL OR s.last_backup_at <= ?)
         AND (s.last_backup_attempt_at IS NULL OR s.last_backup_attempt_at <= ?)
       ORDER BY s.last_backup_attempt_at ASC, s.last_backup_at ASC
       LIMIT ?`
    )
      .bind(nowIso, minBackupBeforeIso, minAttemptBeforeIso, batchSize)
      .all<{ user_id: string }>()
    candidates = results
  } catch (err) {
    console.error('Falha ao consultar fila de backup automático (verifique migration 0006):', err)
    return
  }

  if (candidates.length === 0) return

  for (const { user_id } of candidates) {
    try {
      const attemptAt = new Date().toISOString()
      // Claim atômico ANTES do snapshot: garante rotação da fila mesmo se o runtime matar por limite de 10ms CPU
      const claim = await env.DB.prepare(
        `UPDATE subscriptions
         SET last_backup_attempt_at = ?, updated_at = ?
         WHERE user_id = ?
           AND (last_backup_attempt_at IS NULL OR last_backup_attempt_at <= ?)`
      )
        .bind(attemptAt, attemptAt, user_id, minAttemptBeforeIso)
        .run()

      if ((claim.meta?.changes ?? 0) === 0) continue

      await saveBackup(env, user_id, 'auto')
    } catch (err) {
      console.error('Falha no backup automático', user_id, err)
    }
  }
}
