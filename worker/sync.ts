// worker/sync.ts — Motor de sincronização delta (push/pull LWW) endurecido para escala e segurança no D1
import { TABLES, BOOLEAN_COLUMNS } from './schema'

export interface SyncPushItem {
  table: string
  record: Record<string, unknown>
}

export interface SyncPushResult {
  serverTime: string
  applied: number
  error: { message: string; code?: string } | null
}

export interface SyncPullResult {
  serverTime: string
  changes: Record<string, Record<string, unknown>[]>
  hasMore: boolean
  nextSince: string | null
  nextOffset: number
  error: { message: string; code?: string } | null
}

export const MAX_PUSH_ITEMS = 500
const PULL_PAGE_LIMIT = 2000
const MAX_ID_LENGTH = 128
const MAX_LONG_TEXT_LENGTH = 65_536
const MAX_SHORT_TEXT_LENGTH = 2_048
const LONG_TEXT_COLUMNS = new Set(['notes', 'description'])
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/

function isValidRecordId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= MAX_ID_LENGTH &&
    !CONTROL_CHAR_RE.test(id)
  )
}

/**
 * Isola IDs determinísticos de preferências de sistema por usuário para evitar
 * colisão global de PRIMARY KEY entre diferentes contas no D1.
 */
function scopeSystemRecordId(table: string, id: string, userId: string): string {
  if (table !== 'payees') return id
  if (id === 'system_accounting_period') return `system_accounting_period_${userId}`
  if (id === 'system_report_hidden_categories') return `system_report_hidden_categories_${userId}`
  if (id === 'system_locale_preferences') return `system_locale_preferences_${userId}`
  return id
}

function sanitizeString(table: string, col: string, id: string, val: string): string {
  const isSystemPayeePayload = table === 'payees' && col === 'name' && id.startsWith('system_')
  const maxLen = LONG_TEXT_COLUMNS.has(col) || isSystemPayeePayload
    ? MAX_LONG_TEXT_LENGTH
    : MAX_SHORT_TEXT_LENGTH
  return val.length > maxLen ? val.slice(0, maxLen) : val
}

function toDbValue(table: string, col: string, id: string, val: unknown): unknown {
  if (val === undefined || val === null) return null
  if (typeof val === 'boolean') return val ? 1 : 0
  if (BOOLEAN_COLUMNS[table]?.includes(col) && (val === 'true' || val === 'false')) {
    return val === 'true' ? 1 : 0
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0
  }
  if (typeof val === 'string') {
    return sanitizeString(table, col, id, val)
  }
  if (typeof val === 'object') {
    const json = JSON.stringify(val)
    return json.length > MAX_LONG_TEXT_LENGTH ? json.slice(0, MAX_LONG_TEXT_LENGTH) : json
  }
  return String(val)
}

function normalizeRow(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const { user_id: _u, ...rest } = row
  const bools = BOOLEAN_COLUMNS[table]
  if (bools) {
    for (const c of bools) {
      if (c in rest && rest[c] !== null) rest[c] = rest[c] === 1 || rest[c] === true
    }
  }
  return rest
}

function clampClientTimestamp(rawTs: unknown, serverTime: string): string {
  if (typeof rawTs !== 'string' || !ISO_TS_RE.test(rawTs)) return serverTime
  // Impede clock skew futuro (ex.: relógio do cliente em 2099 travando LWW permanentemente)
  return rawTs > serverTime ? serverTime : rawTs
}

/**
 * Aplica mutações enviadas pelo cliente com:
 * - Validação estrita de schema, tamanho e tipos
 * - Proteção contra clock-skew futuro
 * - Resolução de conflito LWW por timestamp do cliente, mas gravando `updated_at = serverTime`
 *   para garantir que edições feitas offline sempre apareçam no cursor `pull?since=` de outros dispositivos.
 */
export async function runSyncPush(
  db: D1Database,
  userId: string,
  items: SyncPushItem[]
): Promise<SyncPushResult> {
  const serverTime = new Date().toISOString()
  try {
    if (!Array.isArray(items) || items.length === 0) {
      return { serverTime, applied: 0, error: null }
    }
    if (items.length > MAX_PUSH_ITEMS) {
      return {
        serverTime,
        applied: 0,
        error: { message: `Limite máximo de ${MAX_PUSH_ITEMS} itens por requisição excedido.`, code: 'BATCH_TOO_LARGE' },
      }
    }

    const statements: D1PreparedStatement[] = []

    for (const item of items) {
      if (!item || typeof item.table !== 'string') continue
      const allowedCols = TABLES[item.table]
      if (!allowedCols) continue

      const rawRecord = item.record
      if (!rawRecord || typeof rawRecord !== 'object' || !isValidRecordId(rawRecord.id)) continue

      const scopedId = scopeSystemRecordId(item.table, rawRecord.id, userId)
      const clientTs = clampClientTimestamp(rawRecord.updated_at, serverTime)
      const createdAt =
        typeof rawRecord.created_at === 'string' && ISO_TS_RE.test(rawRecord.created_at)
          ? (rawRecord.created_at > serverTime ? serverTime : rawRecord.created_at)
          : clientTs

      const record: Record<string, unknown> = {
        ...rawRecord,
        id: scopedId,
        created_at: createdAt,
        // Grava sempre serverTime no banco para monotonicidade do cursor de pull
        updated_at: serverTime,
      }

      const cols = Object.keys(record).filter(
        (c) => c !== 'user_id' && allowedCols.includes(c) && record[c] !== undefined
      )
      if (!cols.includes('id')) continue

      const allCols = ['user_id', ...cols]
      const insertParams: unknown[] = [
        userId,
        ...cols.map((c) => toDbValue(item.table, c, scopedId, record[c])),
      ]

      const updateCols = cols.filter((c) => c !== 'id' && c !== 'created_at')
      const setSql = updateCols.map((c) => `"${c}" = excluded."${c}"`).join(', ')

      const sql =
        `INSERT INTO ${item.table} (${allCols.map((c) => `"${c}"`).join(', ')}) ` +
        `VALUES (${allCols.map(() => '?').join(', ')}) ` +
        `ON CONFLICT("id") DO UPDATE SET ${setSql} ` +
        `WHERE ${item.table}."user_id" = excluded."user_id" ` +
        `AND ? >= ${item.table}."updated_at"`

      statements.push(db.prepare(sql).bind(...insertParams, clientTs))
    }

    for (let i = 0; i < statements.length; i += 50) {
      await db.batch(statements.slice(i, i + 50))
    }

    return { serverTime, applied: statements.length, error: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { serverTime, applied: 0, error: { message, code: 'SYNC_PUSH_ERROR' } }
  }
}

/**
 * Retorna registros alterados desde `since` com paginação segura em memória/D1.
 * Na 1ª carga (`!since`), busca apenas registros ativos (`deleted_at IS NULL`).
 */
export async function runSyncPull(
  db: D1Database,
  userId: string,
  since?: string | null,
  offset = 0
): Promise<SyncPullResult> {
  const serverTime = new Date().toISOString()
  const tableNames = Object.keys(TABLES)
  const cleanSince = since && ISO_TS_RE.test(since.trim()) ? since.trim() : null
  const safeOffset = Number.isFinite(offset) && offset > 0 ? Math.min(Math.floor(offset), 100_000) : 0
  const fetchLimit = PULL_PAGE_LIMIT + 1

  try {
    const statements = tableNames.map((table) => {
      if (cleanSince) {
        return db
          .prepare(
            `SELECT * FROM ${table}
             WHERE "user_id" = ? AND "updated_at" >= ?
             ORDER BY "updated_at" ASC, "id" ASC
             LIMIT ? OFFSET ?`
          )
          .bind(userId, cleanSince, fetchLimit, safeOffset)
      }
      return db
        .prepare(
          `SELECT * FROM ${table}
           WHERE "user_id" = ? AND "deleted_at" IS NULL
           ORDER BY "updated_at" ASC, "id" ASC
           LIMIT ? OFFSET ?`
        )
        .bind(userId, fetchLimit, safeOffset)
    })

    const results = await db.batch<Record<string, unknown>>(statements)
    const changes: Record<string, Record<string, unknown>[]> = {}
    let hasMore = false
    let minBoundaryTs: string | null = null

    for (let i = 0; i < tableNames.length; i++) {
      const table = tableNames[i]
      const rawRows = results[i].results
      if (rawRows.length > PULL_PAGE_LIMIT) {
        hasMore = true
        const sliced = rawRows.slice(0, PULL_PAGE_LIMIT)
        const lastTs = sliced[sliced.length - 1]?.updated_at
        if (typeof lastTs === 'string' && (!minBoundaryTs || lastTs < minBoundaryTs)) {
          minBoundaryTs = lastTs
        }
        changes[table] = sliced.map((r) => normalizeRow(table, r))
      } else {
        changes[table] = rawRows.map((r) => normalizeRow(table, r))
      }
    }

    let nextSince: string | null = null
    let nextOffset = 0
    if (hasMore) {
      if (cleanSince && minBoundaryTs && minBoundaryTs > cleanSince) {
        nextSince = minBoundaryTs
        nextOffset = 0
      } else {
        // Caso extremo: > PULL_PAGE_LIMIT linhas com exatamente o mesmo updated_at (ou pull inicial sem since)
        nextSince = cleanSince
        nextOffset = safeOffset + PULL_PAGE_LIMIT
      }
    }

    return { serverTime, changes, hasMore, nextSince, nextOffset, error: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      serverTime,
      changes: {},
      hasMore: false,
      nextSince: null,
      nextOffset: 0,
      error: { message, code: 'SYNC_PULL_ERROR' },
    }
  }
}
