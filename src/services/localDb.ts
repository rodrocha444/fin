// src/services/localDb.ts — Banco local IndexedDB (Dexie) otimizado com B-Tree fast-paths,
// soft-delete consistente, outbox atômico sem race condition e compactação de tombstones.
import Dexie, { type Table } from 'dexie'
import type { Tables } from '@/types/database.types'

export type FilterOp =
  | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte'
  | 'like' | 'ilike' | 'in' | 'is'

export type LocalFilter =
  | { kind: 'cond'; col: string; op: string; val: unknown; negate?: boolean }
  | { kind: 'or'; expr: string }

export interface LocalQuerySpec {
  table: string
  op: 'select' | 'insert' | 'update' | 'delete' | 'upsert'
  columns?: string
  count?: boolean
  head?: boolean
  filters: LocalFilter[]
  order: { column: string; ascending: boolean }[]
  limit?: number
  range?: [number, number]
  single?: 'single' | 'maybe'
  values?: unknown
  onConflict?: string
  returning?: boolean
}

export interface LocalQueryResult<T = any> {
  data: T
  error: { message: string; code?: string } | null
  count?: number | null
}

export interface SyncQueueItem {
  /** Chave composta `${table}:${record_id}` para coalescer múltiplas mutações offline */
  key: string
  table: DomainTableName
  record_id: string
  op: 'upsert' | 'delete'
  updated_at: string
}

export interface SyncMetaEntry {
  key: string
  value: string
}

export type DomainTableName =
  | 'accounts'
  | 'category_groups'
  | 'categories'
  | 'budget_months'
  | 'transactions'
  | 'installment_groups'
  | 'scheduled_transactions'
  | 'payees'
  | 'debt_accounts'
  | 'debt_items'
  | 'debt_item_changes'

export type LocalRow = Record<string, unknown> & {
  id: string
  created_at?: string
  updated_at?: string
  deleted_at?: string | null
}

export const DOMAIN_TABLES: readonly DomainTableName[] = [
  'accounts',
  'category_groups',
  'categories',
  'budget_months',
  'transactions',
  'installment_groups',
  'scheduled_transactions',
  'payees',
  'debt_accounts',
  'debt_items',
  'debt_item_changes',
] as const

const DOMAIN_TABLE_SET = new Set<string>(DOMAIN_TABLES)

/** Colunas com índice B-Tree declarado no schema Dexie (elegíveis para fast-path com string/number) */
const INDEXED_COLUMNS: Record<DomainTableName, ReadonlySet<string>> = {
  accounts: new Set(['id', 'updated_at', 'deleted_at']),
  category_groups: new Set(['id', 'updated_at', 'deleted_at', 'sort_order']),
  categories: new Set(['id', 'group_id', 'updated_at', 'deleted_at', 'sort_order']),
  budget_months: new Set(['id', 'month', 'category_id', 'updated_at', 'deleted_at']),
  transactions: new Set([
    'id',
    'account_id',
    'date',
    'category_id',
    'transfer_account_id',
    'installment_group_id',
    'split_group_id',
    'updated_at',
    'deleted_at',
  ]),
  installment_groups: new Set(['id', 'account_id', 'category_id', 'updated_at', 'deleted_at']),
  scheduled_transactions: new Set(['id', 'account_id', 'updated_at', 'deleted_at']),
  payees: new Set(['id', 'name', 'updated_at', 'deleted_at']),
  debt_accounts: new Set(['id', 'updated_at', 'deleted_at']),
  debt_items: new Set(['id', 'debt_account_id', 'status', 'updated_at', 'deleted_at']),
  debt_item_changes: new Set(['id', 'debt_item_id', 'updated_at', 'deleted_at']),
}

const BOOLEAN_COLUMNS: Partial<Record<DomainTableName, readonly string[]>> = {
  accounts: ['is_active'],
  category_groups: ['is_hidden', 'is_system'],
  categories: ['is_hidden'],
  transactions: ['cleared', 'is_scheduled_projection'],
  scheduled_transactions: ['is_active'],
  debt_accounts: ['is_active'],
}

const TABLE_DEFAULTS: Partial<Record<DomainTableName, Record<string, unknown>>> = {
  accounts: { initial_balance: 0, color: '#6366f1', icon: 'bank', is_active: true },
  category_groups: { sort_order: 0, is_hidden: false, is_system: false },
  categories: { sort_order: 0, is_hidden: false },
  budget_months: { budget_type: 'cash', budgeted: 0, activity: 0, available: 0 },
  transactions: { payee: '', cleared: false, type: 'expense', is_scheduled_projection: false },
  scheduled_transactions: { type: 'expense', frequency: 'monthly', is_active: true },
  debt_accounts: { color: '#6366f1', is_active: true },
  debt_items: { status: 'pending' },
}

// ── Instância Dexie ──────────────────────────────────────────────────────────

class FinLocalDatabase extends Dexie {
  accounts!: Table<LocalRow, string>
  category_groups!: Table<LocalRow, string>
  categories!: Table<LocalRow, string>
  budget_months!: Table<LocalRow, string>
  transactions!: Table<LocalRow, string>
  installment_groups!: Table<LocalRow, string>
  scheduled_transactions!: Table<LocalRow, string>
  payees!: Table<LocalRow, string>
  debt_accounts!: Table<LocalRow, string>
  debt_items!: Table<LocalRow, string>
  debt_item_changes!: Table<LocalRow, string>
  _sync_queue!: Table<SyncQueueItem, string>
  _sync_meta!: Table<SyncMetaEntry, string>

  constructor() {
    super('fin_local_db')
    this.version(1).stores({
      accounts: 'id, updated_at, deleted_at, is_active',
      category_groups: 'id, updated_at, deleted_at, sort_order',
      categories: 'id, group_id, updated_at, deleted_at, sort_order',
      budget_months: 'id, month, category_id, updated_at, deleted_at',
      transactions: 'id, account_id, date, category_id, transfer_account_id, installment_group_id, split_group_id, updated_at, deleted_at',
      installment_groups: 'id, account_id, category_id, updated_at, deleted_at',
      scheduled_transactions: 'id, account_id, updated_at, deleted_at',
      payees: 'id, name, updated_at, deleted_at',
      debt_accounts: 'id, updated_at, deleted_at',
      debt_items: 'id, debt_account_id, status, updated_at, deleted_at',
      debt_item_changes: 'id, debt_item_id, updated_at, deleted_at',
      _sync_queue: 'key, table, updated_at',
      _sync_meta: 'key',
    })
  }
}

export const localDb = new FinLocalDatabase()

let persistRequested = false

/** Solicita armazenamento persistente ao navegador (mitiga limpeza de IndexedDB no Safari/iOS). */
export async function requestPersistentStorage(): Promise<boolean> {
  if (persistRequested || typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false
  }
  persistRequested = true
  try {
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

// ── Helpers de normalização, cache de Regex e planejador B-Tree ──────────────

function nowIso(): string {
  return new Date().toISOString()
}

function getDomainTable(name: string): Table<LocalRow, string> {
  if (!DOMAIN_TABLE_SET.has(name)) {
    throw Object.assign(new Error(`Tabela inválida: ${name}`), { code: '42P01' })
  }
  return localDb.table<LocalRow, string>(name)
}

function isIdbScalarKey(val: unknown): val is string | number {
  return typeof val === 'string' || (typeof val === 'number' && Number.isFinite(val))
}

/**
 * Planejador de consulta B-Tree: evita full-scan (`toArray()`) quando há filtro
 * seletivo em chave primária (`id`) ou coluna indexada do IndexedDB.
 */
async function fetchCandidateRows(
  tableName: DomainTableName,
  dexieTable: Table<LocalRow, string>,
  filters: LocalFilter[]
): Promise<LocalRow[]> {
  const indexed = INDEXED_COLUMNS[tableName]

  // 1. Prioridade máxima: lookup O(1) por chave primária `.eq('id', ...)`
  for (const f of filters) {
    if (f.kind === 'cond' && !f.negate && f.col === 'id' && f.op === 'eq' && typeof f.val === 'string') {
      const row = await dexieTable.get(f.val)
      return row ? [row] : []
    }
  }

  // 2. Batch lookup O(k) por chave primária `.in('id', [...])`
  for (const f of filters) {
    if (f.kind === 'cond' && !f.negate && f.col === 'id' && f.op === 'in' && Array.isArray(f.val)) {
      if (f.val.length === 0) return []
      const strIds = f.val.filter((v): v is string => typeof v === 'string')
      if (strIds.length === f.val.length) {
        const rows = await dexieTable.bulkGet(strIds)
        return rows.filter((r): r is LocalRow => r !== undefined)
      }
    }
  }

  // 3. Lookup B-Tree `.eq(indexedCol, val)` ou `.in(indexedCol, vals)`
  for (const f of filters) {
    if (f.kind !== 'cond' || f.negate || !indexed.has(f.col)) continue
    if (f.op === 'eq' && isIdbScalarKey(f.val)) {
      return dexieTable.where(f.col).equals(f.val).toArray()
    }
    if (f.op === 'in' && Array.isArray(f.val)) {
      if (f.val.length === 0) return []
      const keys = f.val.filter(isIdbScalarKey)
      if (keys.length === f.val.length) {
        return dexieTable.where(f.col).anyOf(keys).toArray()
      }
    }
  }

  // 4. Range scan B-Tree (ex.: `date` gte/lte)
  for (const f of filters) {
    if (f.kind !== 'cond' || f.negate || !indexed.has(f.col) || !isIdbScalarKey(f.val)) continue
    if (f.op === 'gte') return dexieTable.where(f.col).aboveOrEqual(f.val).toArray()
    if (f.op === 'gt') return dexieTable.where(f.col).above(f.val).toArray()
    if (f.op === 'lte') return dexieTable.where(f.col).belowOrEqual(f.val).toArray()
    if (f.op === 'lt') return dexieTable.where(f.col).below(f.val).toArray()
  }

  // 5. Fallback: full scan em memória
  return dexieTable.toArray()
}

function normalizeBooleans(table: DomainTableName, row: Record<string, unknown>): Record<string, unknown> {
  const boolCols = BOOLEAN_COLUMNS[table]
  if (!boolCols) return row
  const out = { ...row }
  for (const col of boolCols) {
    if (col in out && out[col] !== null && out[col] !== undefined) {
      const v = out[col]
      out[col] = v === true || v === 1 || v === 'true'
    }
  }
  return out
}

function coerceComparable(table: DomainTableName, col: string, val: unknown): unknown {
  if (val === undefined) return null
  if (BOOLEAN_COLUMNS[table]?.includes(col)) {
    if (val === true || val === 1 || val === 'true') return true
    if (val === false || val === 0 || val === 'false') return false
  }
  return val
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const LIKE_REGEX_CACHE = new Map<string, RegExp>()
const MAX_REGEX_CACHE = 256

function getLikeRegex(pattern: string, caseInsensitive: boolean): RegExp {
  const cacheKey = `${caseInsensitive ? 'i' : 's'}:${pattern}`
  let re = LIKE_REGEX_CACHE.get(cacheKey)
  if (re) return re

  if (LIKE_REGEX_CACHE.size >= MAX_REGEX_CACHE) {
    const firstKey = LIKE_REGEX_CACHE.keys().next().value
    if (firstKey !== undefined) LIKE_REGEX_CACHE.delete(firstKey)
  }

  const normalized = pattern.replace(/\*/g, '%')
  const regexStr = '^' + escapeRegex(normalized).replace(/%/g, '.*').replace(/_/g, '.') + '$'
  re = new RegExp(regexStr, caseInsensitive ? 'is' : 's')
  LIKE_REGEX_CACHE.set(cacheKey, re)
  return re
}

function matchLike(fieldVal: unknown, pattern: string, caseInsensitive: boolean): boolean {
  if (fieldVal === null || fieldVal === undefined) return false
  return getLikeRegex(String(pattern ?? ''), caseInsensitive).test(String(fieldVal))
}

function compareValues(a: unknown, b: unknown): number {
  const aNull = a === null || a === undefined
  const bNull = b === null || b === undefined
  if (aNull && bNull) return 0
  if (aNull) return -1
  if (bNull) return 1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b)
  return String(a).localeCompare(String(b))
}

function evalCond(
  table: DomainTableName,
  row: Record<string, unknown>,
  f: Extract<LocalFilter, { kind: 'cond' }>
): boolean {
  const rawField = row[f.col]
  const field = coerceComparable(table, f.col, rawField)
  let matched = false

  if (f.op === 'is') {
    if (f.val === null || f.val === 'null') {
      matched = field === null || field === undefined
    } else {
      const target = coerceComparable(table, f.col, f.val)
      matched = field === target
    }
  } else if (f.op === 'in') {
    const list = Array.isArray(f.val) ? f.val : []
    matched = list.some((v) => {
      const target = coerceComparable(table, f.col, v)
      return field === target || (field !== null && target !== null && String(field) === String(target))
    })
  } else if (f.op === 'like') {
    matched = matchLike(field, String(f.val ?? ''), false)
  } else if (f.op === 'ilike') {
    matched = matchLike(field, String(f.val ?? ''), true)
  } else {
    const target = coerceComparable(table, f.col, f.val)
    if (target === null) {
      if (f.op === 'eq') matched = field === null
      else if (f.op === 'neq') matched = field !== null
      else matched = false
    } else if (field === null) {
      matched = f.op === 'neq'
    } else {
      const cmp =
        typeof field === 'number' && typeof target === 'number'
          ? field - target
          : typeof field === 'boolean' && typeof target === 'boolean'
            ? Number(field) - Number(target)
            : String(field) < String(target)
              ? -1
              : String(field) > String(target)
                ? 1
                : 0
      switch (f.op) {
        case 'eq': matched = cmp === 0; break
        case 'neq': matched = cmp !== 0; break
        case 'gt': matched = cmp > 0; break
        case 'gte': matched = cmp >= 0; break
        case 'lt': matched = cmp < 0; break
        case 'lte': matched = cmp <= 0; break
        default: matched = false
      }
    }
  }

  return f.negate ? !matched : matched
}

// ── Parser PostgREST para .or(): "a.eq.1,and(b.eq.2,c.eq.3)" ────────────────

function splitTop(s: string): string[] {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      parts.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  if (cur) parts.push(cur)
  return parts
}

function evalGroup(table: DomainTableName, row: Record<string, unknown>, kind: 'and' | 'or', inner: string): boolean {
  const parts = splitTop(inner)
  const check = (raw: string): boolean => {
    const item = raw.trim()
    const group = item.match(/^(and|or)\((.*)\)$/s)
    if (group) return evalGroup(table, row, group[1] as 'and' | 'or', group[2])
    const m = item.match(/^([a-z_]+)\.(not\.)?([a-z]+)\.(.*)$/s)
    if (!m) throw new Error(`Filtro inválido: ${item}`)
    const [, col, neg, op, rawVal] = m
    let val: unknown = rawVal
    if (op === 'in') {
      val = rawVal.replace(/^\(|\)$/g, '').split(',').map((v) => v.replace(/^"|"$/g, ''))
    }
    return evalCond(table, row, { kind: 'cond', col, op, val, negate: Boolean(neg) })
  }
  return kind === 'and' ? parts.every(check) : parts.some(check)
}

function filtersReferenceDeletedAt(filters: LocalFilter[]): boolean {
  return filters.some((f) => {
    if (f.kind === 'cond') return f.col === 'deleted_at'
    return f.expr.includes('deleted_at.')
  })
}

function matchesFilters(table: DomainTableName, row: LocalRow, filters: LocalFilter[], includeDeleted: boolean): boolean {
  if (!includeDeleted && row.deleted_at !== null && row.deleted_at !== undefined) {
    return false
  }
  for (const f of filters) {
    const ok = f.kind === 'or' ? evalGroup(table, row, 'or', f.expr) : evalCond(table, row, f)
    if (!ok) return false
  }
  return true
}

function projectColumns(row: LocalRow, columns?: string): Record<string, unknown> {
  if (!columns || columns.trim() === '*') return { ...row }
  const cols = columns.split(',').map((c) => c.trim()).filter(Boolean)
  const out: Record<string, unknown> = {}
  for (const c of cols) {
    out[c] = row[c] ?? null
  }
  return out
}

function sortRows(rows: LocalRow[], order: { column: string; ascending: boolean }[]): LocalRow[] {
  if (!order.length) return rows
  return [...rows].sort((a, b) => {
    for (const o of order) {
      const cmp = compareValues(a[o.column], b[o.column])
      if (cmp !== 0) return o.ascending ? cmp : -cmp
    }
    return 0
  })
}

// ── Motor de execução local (QuerySpec → Dexie) ──────────────────────────────

export async function runLocalQuery<T = any>(spec: LocalQuerySpec): Promise<LocalQueryResult<T>> {
  try {
    const tableName = spec.table as DomainTableName
    const dexieTable = getDomainTable(tableName)
    const includeDeleted = filtersReferenceDeletedAt(spec.filters)
    let resultRows: LocalRow[] = []
    let count: number | null = null

    if (spec.op === 'select') {
      const candidates = await fetchCandidateRows(tableName, dexieTable, spec.filters)
      let matched = candidates.filter((r) => matchesFilters(tableName, r, spec.filters, includeDeleted))

      if (spec.count) {
        count = matched.length
        if (spec.head) return { data: null as T, count, error: null }
      }

      if (spec.order.length > 0) {
        matched = sortRows(matched, spec.order)
      }

      let offset = 0
      let limit = spec.limit
      if (spec.range) {
        offset = Math.max(0, spec.range[0])
        limit = Math.max(0, spec.range[1] - spec.range[0] + 1)
      }
      if (spec.single) {
        limit = Math.min(limit ?? 2, 2)
      }
      if (offset > 0 || limit !== undefined) {
        const end = limit !== undefined ? offset + Math.max(0, Math.floor(limit)) : undefined
        matched = matched.slice(offset, end)
      }

      resultRows = matched.map((r) => normalizeBooleans(tableName, r) as LocalRow)
    } else if (spec.op === 'insert' || spec.op === 'upsert') {
      const inputRows = Array.isArray(spec.values)
        ? (spec.values as Record<string, unknown>[])
        : spec.values
          ? [spec.values as Record<string, unknown>]
          : []
      const now = nowIso()
      const defaults = TABLE_DEFAULTS[tableName] ?? {}
      const conflictCol = spec.onConflict || 'id'

      resultRows = await localDb.transaction('rw', [dexieTable, localDb._sync_queue], async () => {
        const written: LocalRow[] = []
        const queueItems: SyncQueueItem[] = []

        // Pré-carrega em lote único O(k) via bulkGet quando conflito é 'id'
        const existingById = new Map<string, LocalRow>()
        let allExisting: LocalRow[] | null = null

        if (conflictCol === 'id') {
          const ids = inputRows
            .map((r) => r.id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0)
          if (ids.length > 0) {
            const fetched = await dexieTable.bulkGet(ids)
            for (const row of fetched) {
              if (row) existingById.set(row.id, row)
            }
          }
        } else {
          allExisting = await dexieTable.toArray()
        }

        for (const raw of inputRows) {
          if (!raw.id || typeof raw.id !== 'string') {
            throw Object.assign(new Error('Campo id é obrigatório'), { code: '23502' })
          }

          const existing = conflictCol === 'id'
            ? existingById.get(raw.id)
            : allExisting?.find((r) => r[conflictCol] === raw[conflictCol])

          if (spec.op === 'insert' && existing && (existing.deleted_at === null || existing.deleted_at === undefined)) {
            throw Object.assign(new Error(`Registro duplicado em ${tableName}: ${raw.id}`), { code: '23505' })
          }

          const cleaned: Record<string, unknown> = {}
          for (const [k, v] of Object.entries(raw)) {
            if (v !== undefined) cleaned[k] = v
          }

          const base = existing && spec.op === 'upsert' ? existing : {}
          const merged: LocalRow = normalizeBooleans(tableName, {
            ...defaults,
            ...base,
            ...cleaned,
            id: (existing && spec.op === 'upsert' ? existing.id : raw.id) as string,
            created_at: (cleaned.created_at ?? existing?.created_at ?? now) as string,
            updated_at: (cleaned.updated_at ?? now) as string,
            deleted_at: null,
          }) as LocalRow

          existingById.set(merged.id, merged)
          written.push(merged)
          queueItems.push({
            key: `${tableName}:${merged.id}`,
            table: tableName,
            record_id: merged.id,
            op: 'upsert',
            updated_at: merged.updated_at!,
          })
        }

        if (written.length > 0) {
          await dexieTable.bulkPut(written)
          await localDb._sync_queue.bulkPut(queueItems)
        }
        return written
      })
    } else if (spec.op === 'update') {
      const patchRaw = (Array.isArray(spec.values) ? spec.values[0] : spec.values) as Record<string, unknown> | undefined
      const patch: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(patchRaw ?? {})) {
        if (k !== 'id' && k !== 'user_id' && v !== undefined) patch[k] = v
      }
      const now = nowIso()

      resultRows = await localDb.transaction('rw', [dexieTable, localDb._sync_queue], async () => {
        const candidates = await fetchCandidateRows(tableName, dexieTable, spec.filters)
        const matched = candidates.filter((r) => matchesFilters(tableName, r, spec.filters, includeDeleted))
        if (matched.length === 0) return []

        const updated: LocalRow[] = []
        const queueItems: SyncQueueItem[] = []
        for (const row of matched) {
          const next = normalizeBooleans(tableName, {
            ...row,
            ...patch,
            updated_at: (patch.updated_at ?? now) as string,
          }) as LocalRow
          updated.push(next)
          queueItems.push({
            key: `${tableName}:${next.id}`,
            table: tableName,
            record_id: next.id,
            op: next.deleted_at ? 'delete' : 'upsert',
            updated_at: next.updated_at!,
          })
        }

        await dexieTable.bulkPut(updated)
        await localDb._sync_queue.bulkPut(queueItems)
        return updated
      })
    } else if (spec.op === 'delete') {
      const now = nowIso()
      resultRows = await localDb.transaction('rw', [dexieTable, localDb._sync_queue], async () => {
        const candidates = await fetchCandidateRows(tableName, dexieTable, spec.filters)
        const matched = candidates.filter((r) => matchesFilters(tableName, r, spec.filters, includeDeleted))
        if (matched.length === 0) return []

        const tombstones: LocalRow[] = []
        const queueItems: SyncQueueItem[] = []
        for (const row of matched) {
          const next: LocalRow = {
            ...row,
            deleted_at: now,
            updated_at: now,
          }
          tombstones.push(next)
          queueItems.push({
            key: `${tableName}:${next.id}`,
            table: tableName,
            record_id: next.id,
            op: 'delete',
            updated_at: now,
          })
        }

        await dexieTable.bulkPut(tombstones)
        await localDb._sync_queue.bulkPut(queueItems)
        return tombstones
      })
    }

    if (spec.op !== 'select' && !spec.returning) {
      return { data: null as T, count, error: null }
    }

    const projected = spec.op === 'select'
      ? resultRows.map((r) => projectColumns(r, spec.columns))
      : resultRows

    if (spec.single) {
      if (projected.length === 1) return { data: projected[0] as T, count, error: null }
      if (projected.length === 0 && spec.single === 'maybe') return { data: null as T, count, error: null }
      return {
        data: null as T,
        count,
        error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' },
      }
    }

    return { data: projected as T, count, error: null }
  } catch (err) {
    const e = err as { message?: string; code?: string }
    return {
      data: null as T,
      error: { message: e?.message ?? String(err), code: e?.code ?? 'LOCAL_DB_ERROR' },
    }
  }
}

// ── Bootstrap local em transação única de leitura ────────────────────────────

export interface LocalBootstrapData {
  accounts: Tables<'accounts'>[]
  category_groups: Tables<'category_groups'>[]
  categories: Tables<'categories'>[]
  budget_months: Tables<'budget_months'>[]
  transactions: Tables<'transactions'>[]
  installment_groups: Tables<'installment_groups'>[]
  debt_accounts: Tables<'debt_accounts'>[]
  debt_items: Tables<'debt_items'>[]
  payees: Tables<'payees'>[]
}

const isActiveRow = (r: LocalRow) => r.deleted_at === null || r.deleted_at === undefined

/** Carrega todas as tabelas iniciais do IndexedDB em uma única transação de leitura. */
export async function runLocalBootstrap(): Promise<LocalBootstrapData> {
  return localDb.transaction(
    'r',
    [
      localDb.accounts,
      localDb.category_groups,
      localDb.categories,
      localDb.budget_months,
      localDb.transactions,
      localDb.installment_groups,
      localDb.debt_accounts,
      localDb.debt_items,
      localDb.payees,
    ],
    async () => {
      const [
        accounts,
        category_groups,
        categories,
        budget_months,
        transactions,
        installment_groups,
        debt_accounts,
        debt_items,
        payees,
      ] = await Promise.all([
        localDb.accounts.toArray(),
        localDb.category_groups.toArray(),
        localDb.categories.toArray(),
        localDb.budget_months.toArray(),
        localDb.transactions.toArray(),
        localDb.installment_groups.toArray(),
        localDb.debt_accounts.toArray(),
        localDb.debt_items.toArray(),
        localDb.payees.toArray(),
      ])

      const sortByOrder = (rows: LocalRow[]) =>
        rows
          .filter(isActiveRow)
          .sort((a, b) => compareValues(a.sort_order, b.sort_order) || compareValues(a.id, b.id))

      return {
        accounts: accounts.filter(isActiveRow).map((r) => normalizeBooleans('accounts', r)) as unknown as Tables<'accounts'>[],
        category_groups: sortByOrder(category_groups).map((r) => normalizeBooleans('category_groups', r)) as unknown as Tables<'category_groups'>[],
        categories: sortByOrder(categories).map((r) => normalizeBooleans('categories', r)) as unknown as Tables<'categories'>[],
        budget_months: budget_months.filter(isActiveRow) as unknown as Tables<'budget_months'>[],
        transactions: transactions.filter(isActiveRow).map((r) => normalizeBooleans('transactions', r)) as unknown as Tables<'transactions'>[],
        installment_groups: installment_groups.filter(isActiveRow) as unknown as Tables<'installment_groups'>[],
        debt_accounts: debt_accounts.filter(isActiveRow).map((r) => normalizeBooleans('debt_accounts', r)) as unknown as Tables<'debt_accounts'>[],
        debt_items: debt_items.filter(isActiveRow) as unknown as Tables<'debt_items'>[],
        payees: payees.filter(isActiveRow) as unknown as Tables<'payees'>[],
      }
    }
  )
}

// ── Utilitários de Outbox / Sync endurecidos contra Race Conditions ──────────

export async function getPendingSyncItems(): Promise<SyncQueueItem[]> {
  return localDb._sync_queue.orderBy('updated_at').toArray()
}

/**
 * Busca registros locais correspondentes a um lote de itens da fila em uma única transação de leitura.
 */
export async function getLocalRecordsForSyncBatch(
  entries: SyncQueueItem[]
): Promise<Array<{ entry: SyncQueueItem; record: LocalRow | undefined }>> {
  if (entries.length === 0) return []
  const byTable = new Map<DomainTableName, SyncQueueItem[]>()
  for (const e of entries) {
    let list = byTable.get(e.table)
    if (!list) {
      list = []
      byTable.set(e.table, list)
    }
    list.push(e)
  }

  const tables = Array.from(byTable.keys()).map((t) => localDb.table<LocalRow, string>(t))
  const foundMap = new Map<string, LocalRow>()

  await localDb.transaction('r', tables, async () => {
    await Promise.all(
      Array.from(byTable.entries()).map(async ([tableName, group]) => {
        const rows = await localDb.table<LocalRow, string>(tableName).bulkGet(group.map((g) => g.record_id))
        for (let i = 0; i < group.length; i++) {
          const row = rows[i]
          if (row) foundMap.set(group[i].key, row)
        }
      })
    )
  })

  return entries.map((entry) => ({ entry, record: foundMap.get(entry.key) }))
}

/**
 * Remove da fila APENAS os itens que não sofreram nova edição local enquanto o request de push estava em voo.
 */
export async function ackSyncedItems(
  acked: Array<{ key: string; updated_at: string }>
): Promise<void> {
  if (acked.length === 0) return
  await localDb.transaction('rw', localDb._sync_queue, async () => {
    const currentItems = await localDb._sync_queue.bulkGet(acked.map((a) => a.key))
    const keysToDelete: string[] = []
    for (let i = 0; i < acked.length; i++) {
      const current = currentItems[i]
      if (current && current.updated_at <= acked[i].updated_at) {
        keysToDelete.push(acked[i].key)
      }
    }
    if (keysToDelete.length > 0) {
      await localDb._sync_queue.bulkDelete(keysToDelete)
    }
  })
}

export async function getSyncMeta(key: string): Promise<string | null> {
  const entry = await localDb._sync_meta.get(key)
  return entry?.value ?? null
}

export async function setSyncMeta(key: string, value: string): Promise<void> {
  await localDb._sync_meta.put({ key, value })
}

export async function getPendingSyncCount(): Promise<number> {
  return localDb._sync_queue.count()
}

export interface LocalDataSummary {
  accounts: number
  categoryGroups: number
  categories: number
  budgetMonths: number
  transactions: number
  installmentGroups: number
  scheduledTransactions: number
  payees: number
  debtAccounts: number
  debtItems: number
  debtItemChanges: number
  total: number
}

/**
 * Conta registros ativos no banco local (ignorando marcadores de sistema em `payees`)
 * para detectar se há dados locais antes de vincular/sincronizar com uma conta em nuvem.
 */
export async function getLocalDataSummary(): Promise<LocalDataSummary> {
  return localDb.transaction(
    'r',
    DOMAIN_TABLES.map((t) => localDb.table(t)),
    async () => {
      const [
        accounts,
        categoryGroups,
        categories,
        budgetMonths,
        transactions,
        installmentGroups,
        scheduledTransactions,
        payees,
        debtAccounts,
        debtItems,
        debtItemChanges,
      ] = await Promise.all([
        localDb.accounts.toArray().then((rows) => rows.filter(isActiveRow).length),
        localDb.category_groups.toArray().then((rows) => rows.filter(isActiveRow).length),
        localDb.categories.toArray().then((rows) => rows.filter(isActiveRow).length),
        localDb.budget_months.toArray().then((rows) => rows.filter(isActiveRow).length),
        localDb.transactions.toArray().then((rows) => rows.filter(isActiveRow).length),
        localDb.installment_groups.toArray().then((rows) => rows.filter(isActiveRow).length),
        localDb.scheduled_transactions.toArray().then((rows) => rows.filter(isActiveRow).length),
        localDb.payees
          .toArray()
          .then((rows) => rows.filter((r) => isActiveRow(r) && !String(r.id).startsWith('system_')).length),
        localDb.debt_accounts.toArray().then((rows) => rows.filter(isActiveRow).length),
        localDb.debt_items.toArray().then((rows) => rows.filter(isActiveRow).length),
        localDb.debt_item_changes.toArray().then((rows) => rows.filter(isActiveRow).length),
      ])

      const total =
        accounts +
        categoryGroups +
        categories +
        budgetMonths +
        transactions +
        installmentGroups +
        scheduledTransactions +
        payees +
        debtAccounts +
        debtItems +
        debtItemChanges

      return {
        accounts,
        categoryGroups,
        categories,
        budgetMonths,
        transactions,
        installmentGroups,
        scheduledTransactions,
        payees,
        debtAccounts,
        debtItems,
        debtItemChanges,
        total,
      }
    }
  )
}

/**
 * Enfileira todos os registros ativos locais para push (migração Free → Pro no primeiro sync).
 */
export async function enqueueAllLocalRecordsForSync(): Promise<number> {
  let total = 0
  const now = nowIso()

  await localDb.transaction(
    'rw',
    [...DOMAIN_TABLES.map((t) => localDb.table(t)), localDb._sync_queue],
    async () => {
      const queueItems: SyncQueueItem[] = []
      for (const tableName of DOMAIN_TABLES) {
        const rows = (await localDb.table<LocalRow, string>(tableName).toArray()).filter(isActiveRow)
        for (const row of rows) {
          queueItems.push({
            key: `${tableName}:${row.id}`,
            table: tableName,
            record_id: row.id,
            op: 'upsert',
            updated_at: row.updated_at ?? now,
          })
        }
      }
      if (queueItems.length > 0) {
        await localDb._sync_queue.bulkPut(queueItems)
      }
      total = queueItems.length
    }
  )

  return total
}

/**
 * Aplica registros recebidos da nuvem no Dexie usando Last-Write-Wins (updated_at),
 * protegendo registros que possuam mutações locais mais recentes ainda não enviadas no `_sync_queue`.
 */
export async function applyRemoteChanges(
  changes: Record<string, Record<string, unknown>[]>
): Promise<number> {
  const tablesToTouch = Object.keys(changes).filter(
    (t): t is DomainTableName => DOMAIN_TABLE_SET.has(t) && Array.isArray(changes[t]) && changes[t].length > 0
  )
  if (tablesToTouch.length === 0) return 0

  let applied = 0

  await localDb.transaction(
    'rw',
    [...tablesToTouch.map((t) => localDb.table(t)), localDb._sync_queue],
    async () => {
      for (const tableName of tablesToTouch) {
        const dexieTable = localDb.table<LocalRow, string>(tableName)
        const incoming = changes[tableName]
        const ids = incoming
          .map((r) => r.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
        if (ids.length === 0) continue

        const [existingList, dirtyList] = await Promise.all([
          dexieTable.bulkGet(ids),
          localDb._sync_queue.bulkGet(ids.map((id) => `${tableName}:${id}`)),
        ])

        const existingMap = new Map<string, LocalRow>()
        for (const row of existingList) {
          if (row) existingMap.set(row.id, row)
        }
        const dirtyMap = new Map<string, SyncQueueItem>()
        for (const q of dirtyList) {
          if (q) dirtyMap.set(q.record_id, q)
        }

        const toPut: LocalRow[] = []
        const resolvedQueueKeys: string[] = []

        for (const raw of incoming) {
          if (typeof raw.id !== 'string' || !raw.id) continue
          const existing = existingMap.get(raw.id)
          const dirty = dirtyMap.get(raw.id)
          const remoteUpdated = typeof raw.updated_at === 'string' ? raw.updated_at : ''
          const localUpdated = existing?.updated_at ?? ''

          // Se há mutação local pendente mais recente que o servidor, preserva a versão local
          if (dirty && dirty.updated_at > remoteUpdated) {
            continue
          }

          if (!existing || !localUpdated || remoteUpdated >= localUpdated) {
            const normalized = normalizeBooleans(tableName, {
              ...raw,
              deleted_at: raw.deleted_at ?? null,
            }) as LocalRow
            toPut.push(normalized)
            if (dirty && remoteUpdated >= dirty.updated_at) {
              resolvedQueueKeys.push(dirty.key)
            }
          }
        }

        if (toPut.length > 0) {
          await dexieTable.bulkPut(toPut)
          applied += toPut.length
        }
        if (resolvedQueueKeys.length > 0) {
          await localDb._sync_queue.bulkDelete(resolvedQueueKeys)
        }
      }
    }
  )

  return applied
}

const TOMBSTONE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000 // 30 dias

/**
 * Compacta tombstones locais (`deleted_at`) com mais de 30 dias que não estejam pendentes na fila de sync.
 * Evita crescimento indefinido do IndexedDB ao longo de anos de uso.
 */
export async function pruneOldTombstones(isProSynced: boolean): Promise<number> {
  const cutoffIso = new Date(Date.now() - TOMBSTONE_RETENTION_MS).toISOString()
  let purged = 0

  await localDb.transaction(
    'rw',
    [...DOMAIN_TABLES.map((t) => localDb.table(t)), localDb._sync_queue],
    async () => {
      // No modo Free sem sync, limpa também itens órfãos muito antigos da fila para não acumular eternamente
      if (!isProSynced) {
        const oldQueueKeys = await localDb._sync_queue
          .where('updated_at')
          .below(cutoffIso)
          .primaryKeys()
        if (oldQueueKeys.length > 0) {
          await localDb._sync_queue.bulkDelete(oldQueueKeys)
        }
      }

      const pendingItems = await localDb._sync_queue.toArray()
      const pendingKeySet = new Set(pendingItems.map((p) => p.key))

      for (const tableName of DOMAIN_TABLES) {
        const table = localDb.table<LocalRow, string>(tableName)
        const oldDeleted = await table.where('deleted_at').below(cutoffIso).toArray()
        const idsToPurge = oldDeleted
          .filter((r) => r.deleted_at && !pendingKeySet.has(`${tableName}:${r.id}`))
          .map((r) => r.id)
        if (idsToPurge.length > 0) {
          await table.bulkDelete(idsToPurge)
          purged += idsToPurge.length
        }
      }
    }
  )

  return purged
}

/** Limpa completamente o banco local (uso administrativo / troca de conta). */
export async function clearLocalDatabase(): Promise<void> {
  await localDb.transaction(
    'rw',
    [...DOMAIN_TABLES.map((t) => localDb.table(t)), localDb._sync_queue, localDb._sync_meta],
    async () => {
      await Promise.all([
        ...DOMAIN_TABLES.map((t) => localDb.table(t).clear()),
        localDb._sync_queue.clear(),
        localDb._sync_meta.clear(),
      ])
    }
  )
}
