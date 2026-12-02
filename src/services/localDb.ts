// src/services/localDb.ts — Banco local IndexedDB (Dexie) + motor de consultas compatível com QuerySpec
// Fonte primária de leitura/escrita (arquitetura local-first). Soft-delete consistente + outbox de sync.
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

// ── Helpers de normalização e comparação ─────────────────────────────────────

function nowIso(): string {
  return new Date().toISOString()
}

function getDomainTable(name: string): Table<LocalRow, string> {
  if (!DOMAIN_TABLE_SET.has(name)) {
    throw Object.assign(new Error(`Tabela inválida: ${name}`), { code: '42P01' })
  }
  return localDb.table<LocalRow, string>(name)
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

function matchLike(fieldVal: unknown, pattern: string, caseInsensitive: boolean): boolean {
  if (fieldVal === null || fieldVal === undefined) return false
  const normalized = String(pattern ?? '').replace(/\*/g, '%')
  const regexStr = '^' + escapeRegex(normalized).replace(/%/g, '.*').replace(/_/g, '.') + '$'
  const re = new RegExp(regexStr, caseInsensitive ? 'is' : 's')
  return re.test(String(fieldVal))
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
      const allRows = await dexieTable.toArray()
      let matched = allRows.filter((r) => matchesFilters(tableName, r, spec.filters, includeDeleted))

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
        const allExisting = conflictCol !== 'id' ? await dexieTable.toArray() : null

        for (const raw of inputRows) {
          if (!raw.id || typeof raw.id !== 'string') {
            throw Object.assign(new Error('Campo id é obrigatório'), { code: '23502' })
          }

          let existing: LocalRow | undefined
          if (conflictCol === 'id') {
            existing = await dexieTable.get(raw.id)
          } else if (allExisting) {
            existing = allExisting.find((r) => r[conflictCol] === raw[conflictCol])
          }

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
        const allRows = await dexieTable.toArray()
        const matched = allRows.filter((r) => matchesFilters(tableName, r, spec.filters, includeDeleted))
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
      // Soft-delete consistente: marca deleted_at e updated_at + enfileira tombstone para o sync
      const now = nowIso()
      resultRows = await localDb.transaction('rw', [dexieTable, localDb._sync_queue], async () => {
        const allRows = await dexieTable.toArray()
        const matched = allRows.filter((r) => matchesFilters(tableName, r, spec.filters, includeDeleted))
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

// ── Utilitários de Outbox / Sync (base para a Etapa 3) ───────────────────────

export async function getPendingSyncItems(): Promise<SyncQueueItem[]> {
  return localDb._sync_queue.orderBy('updated_at').toArray()
}

export async function clearSyncedItems(keys: string[]): Promise<void> {
  if (keys.length === 0) return
  await localDb._sync_queue.bulkDelete(keys)
}

export async function getSyncMeta(key: string): Promise<string | null> {
  const entry = await localDb._sync_meta.get(key)
  return entry?.value ?? null
}

export async function setSyncMeta(key: string, value: string): Promise<void> {
  await localDb._sync_meta.put({ key, value })
}

/** Limpa completamente o banco local (uso administrativo / reset total). */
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
