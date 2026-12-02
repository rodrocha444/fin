// worker/db.ts — Compilador de consultas (spec JSON → SQL parametrizado D1)
// Substitui PostgREST + RLS: toda query é escopada por user_id da sessão.
import { TABLES, BOOLEAN_COLUMNS } from './schema'

export type FilterOp =
  | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte'
  | 'like' | 'ilike' | 'in' | 'is'

export type Filter =
  | { kind: 'cond'; col: string; op: FilterOp; val: unknown; negate?: boolean }
  | { kind: 'or'; expr: string }

export interface QuerySpec {
  table: string
  op: 'select' | 'insert' | 'update' | 'delete' | 'upsert'
  columns?: string
  count?: boolean
  head?: boolean
  filters?: Filter[]
  order?: { column: string; ascending: boolean }[]
  limit?: number
  range?: [number, number]
  single?: 'single' | 'maybe'
  values?: Record<string, unknown> | Record<string, unknown>[]
  onConflict?: string
  returning?: boolean
}

export interface QueryResult {
  data: unknown
  count?: number | null
  error: { message: string; code?: string } | null
}

class QueryError extends Error {
  constructor(message: string, public code?: string) {
    super(message)
  }
}

const OP_SQL: Record<string, string> = {
  eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=',
}
const MAX_INLINE_PARAMS = 60
const NOW_SQL = "strftime('%Y-%m-%dT%H:%M:%fZ','now')"

function assertCol(table: string, col: string): string {
  if (!TABLES[table].includes(col)) {
    throw new QueryError(`Coluna inválida: ${table}.${col}`, '42703')
  }
  return `"${col}"`
}

function toDbValue(table: string, col: string, val: unknown): unknown {
  if (val === undefined) return null
  if (typeof val === 'boolean') return val ? 1 : 0
  if (BOOLEAN_COLUMNS[table]?.includes(col) && (val === 'true' || val === 'false')) {
    return val === 'true' ? 1 : 0
  }
  if (val !== null && typeof val === 'object') return JSON.stringify(val)
  return val
}

function inlineLiteral(v: unknown): string {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return `'${String(v).replace(/'/g, "''")}'`
}

interface Built { sql: string; params: unknown[] }

function condSql(table: string, f: Extract<Filter, { kind: 'cond' }>, params: unknown[]): string {
  const col = assertCol(table, f.col)
  let sql: string
  if (f.op === 'is') {
    const v = f.val
    if (v === null || v === 'null') sql = `${col} IS NULL`
    else {
      params.push(toDbValue(table, f.col, v === 'true' || v === true ? true : v === 'false' || v === false ? false : v))
      sql = `${col} IS ?`
    }
  } else if (f.op === 'in') {
    const list = Array.isArray(f.val) ? f.val : []
    if (list.length === 0) sql = '0'
    else if (list.length > MAX_INLINE_PARAMS) {
      sql = `${col} IN (${list.map((v) => inlineLiteral(toDbValue(table, f.col, v))).join(',')})`
    } else {
      list.forEach((v) => params.push(toDbValue(table, f.col, v)))
      sql = `${col} IN (${list.map(() => '?').join(',')})`
    }
  } else if (f.op === 'like' || f.op === 'ilike') {
    params.push(String(f.val ?? '').replace(/\*/g, '%'))
    sql = `${col} LIKE ?`
  } else {
    const op = OP_SQL[f.op]
    if (!op) throw new QueryError(`Operador inválido: ${f.op}`)
    if (f.val === null) {
      sql = f.op === 'eq' ? `${col} IS NULL` : f.op === 'neq' ? `${col} IS NOT NULL` : '0'
    } else {
      params.push(toDbValue(table, f.col, f.val))
      sql = `${col} ${op} ?`
    }
  }
  return f.negate ? `NOT (${sql})` : sql
}

// ── Parser da sintaxe PostgREST de .or(): "a.eq.1,and(b.eq.2,c.eq.3)" ──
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
    } else cur += ch
  }
  if (cur) parts.push(cur)
  return parts
}

function groupSql(table: string, kind: string, inner: string, params: unknown[]): string {
  const parts = splitTop(inner).map((raw) => {
    const item = raw.trim()
    const group = item.match(/^(and|or)\((.*)\)$/s)
    if (group) return `(${groupSql(table, group[1], group[2], params)})`
    const m = item.match(/^([a-z_]+)\.(not\.)?([a-z]+)\.(.*)$/s)
    if (!m) throw new QueryError(`Filtro inválido: ${item}`)
    const [, col, neg, op, rawVal] = m
    let val: unknown = rawVal
    if (op === 'in') val = rawVal.replace(/^\(|\)$/g, '').split(',').map((v) => v.replace(/^"|"$/g, ''))
    return condSql(table, { kind: 'cond', col, op: op as FilterOp, val, negate: Boolean(neg) }, params)
  })
  return parts.join(kind === 'and' ? ' AND ' : ' OR ')
}

function whereSql(spec: QuerySpec, userId: string, params: unknown[]): string {
  params.push(userId)
  const clauses = ['"user_id" = ?']
  for (const f of spec.filters ?? []) {
    if (f.kind === 'or') clauses.push(`(${groupSql(spec.table, 'or', f.expr, params)})`)
    else clauses.push(condSql(spec.table, f, params))
  }
  return clauses.join(' AND ')
}

function selectCols(table: string, columns?: string): string {
  if (!columns || columns.trim() === '*') return '*'
  return columns
    .split(',')
    .map((c) => assertCol(table, c.trim()))
    .join(', ')
}

function normalizeRow(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const bools = BOOLEAN_COLUMNS[table]
  if (!bools) return row
  for (const c of bools) {
    if (c in row && row[c] !== null) row[c] = row[c] === 1 || row[c] === true
  }
  return row
}

function buildWrite(spec: QuerySpec, userId: string): Built[] {
  const table = spec.table
  const rows = Array.isArray(spec.values) ? spec.values : spec.values ? [spec.values] : []
  const out: Built[] = []

  if (spec.op === 'insert' || spec.op === 'upsert') {
    for (const row of rows) {
      const cols = Object.keys(row).filter((c) => c !== 'user_id' && row[c] !== undefined)
      if (!('id' in row)) throw new QueryError('Campo id é obrigatório', '23502')
      cols.forEach((c) => assertCol(table, c))
      const allCols = ['user_id', ...cols]
      const params: unknown[] = [userId, ...cols.map((c) => toDbValue(table, c, row[c]))]
      let sql = `INSERT INTO ${table} (${allCols.map((c) => `"${c}"`).join(', ')}) VALUES (${allCols.map(() => '?').join(', ')})`
      if (spec.op === 'upsert') {
        const conflict = assertCol(table, spec.onConflict || 'id')
        const updates = cols.filter((c) => c !== 'id' && c !== 'created_at')
        if (!cols.includes('updated_at')) updates.push('updated_at')
        const setSql = updates
          .map((c) => (c === 'updated_at' && !cols.includes('updated_at') ? `"updated_at" = ${NOW_SQL}` : `"${c}" = excluded."${c}"`))
          .join(', ')
        sql += ` ON CONFLICT(${conflict}) DO UPDATE SET ${setSql} WHERE ${table}."user_id" = excluded."user_id"`
      }
      sql += ' RETURNING *'
      out.push({ sql, params })
    }
    return out
  }

  if (spec.op === 'update') {
    const row = (rows[0] ?? {}) as Record<string, unknown>
    const cols = Object.keys(row).filter((c) => c !== 'user_id' && c !== 'id' && row[c] !== undefined)
    cols.forEach((c) => assertCol(table, c))
    const sets = cols.map((c) => `"${c}" = ?`)
    const params: unknown[] = cols.map((c) => toDbValue(table, c, row[c]))
    if (!cols.includes('updated_at')) sets.push(`"updated_at" = ${NOW_SQL}`)
    const where = whereSql(spec, userId, params)
    out.push({ sql: `UPDATE ${table} SET ${sets.join(', ')} WHERE ${where} RETURNING *`, params })
    return out
  }

  // delete
  const params: unknown[] = []
  const where = whereSql(spec, userId, params)
  out.push({ sql: `DELETE FROM ${table} WHERE ${where} RETURNING *`, params })
  return out
}

export async function runQuery(db: D1Database, spec: QuerySpec, userId: string): Promise<QueryResult> {
  try {
    if (!TABLES[spec.table]) throw new QueryError(`Tabela inválida: ${spec.table}`, '42P01')
    const table = spec.table
    let rows: Record<string, unknown>[] = []
    let count: number | null = null

    if (spec.op === 'select') {
      const params: unknown[] = []
      const where = whereSql(spec, userId, params)

      if (spec.count) {
        const res = await db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${where}`).bind(...params).first<{ c: number }>()
        count = res?.c ?? 0
        if (spec.head) return { data: null, count, error: null }
      }

      let sql = `SELECT ${selectCols(table, spec.columns)} FROM ${table} WHERE ${where}`
      if (spec.order?.length) {
        sql += ' ORDER BY ' + spec.order.map((o) => `${assertCol(table, o.column)} ${o.ascending ? 'ASC' : 'DESC'}`).join(', ')
      }
      let limit = spec.limit
      let offset = 0
      if (spec.range) {
        offset = Math.max(0, spec.range[0])
        limit = spec.range[1] - spec.range[0] + 1
      }
      if (spec.single) limit = Math.min(limit ?? 2, 2)
      if (limit !== undefined) sql += ` LIMIT ${Math.max(0, Math.floor(limit))}`
      if (offset) sql += ` OFFSET ${Math.floor(offset)}`
      const res = await db.prepare(sql).bind(...params).all<Record<string, unknown>>()
      rows = res.results
    } else {
      const statements = buildWrite(spec, userId)
      for (let i = 0; i < statements.length; i += 50) {
        const chunk = statements.slice(i, i + 50)
        const results = await db.batch<Record<string, unknown>>(chunk.map((s) => db.prepare(s.sql).bind(...s.params)))
        for (const r of results) rows.push(...r.results)
      }
      // upsert com WHERE de ownership pode não retornar linha → ignora silenciosamente
    }

    rows = rows.map((r) => normalizeRow(table, r))

    if (spec.op !== 'select' && !spec.returning) {
      return { data: null, count, error: null }
    }
    if (spec.single) {
      if (rows.length === 1) return { data: rows[0], count, error: null }
      if (rows.length === 0 && spec.single === 'maybe') return { data: null, count, error: null }
      return {
        data: null,
        count,
        error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' },
      }
    }
    return { data: rows, count, error: null }
  } catch (err) {
    if (err instanceof QueryError) return { data: null, error: { message: err.message, code: err.code } }
    const message = err instanceof Error ? err.message : String(err)
    return { data: null, error: { message, code: 'D1_ERROR' } }
  }
}

const BOOTSTRAP_QUERIES = [
  { key: 'accounts', table: 'accounts', sql: 'SELECT * FROM accounts WHERE "user_id" = ?' },
  { key: 'category_groups', table: 'category_groups', sql: 'SELECT * FROM category_groups WHERE "user_id" = ? ORDER BY "sort_order" ASC, "id" ASC' },
  { key: 'categories', table: 'categories', sql: 'SELECT * FROM categories WHERE "user_id" = ? ORDER BY "sort_order" ASC, "id" ASC' },
  { key: 'budget_months', table: 'budget_months', sql: 'SELECT * FROM budget_months WHERE "user_id" = ?' },
  { key: 'transactions', table: 'transactions', sql: 'SELECT * FROM transactions WHERE "user_id" = ?' },
  { key: 'installment_groups', table: 'installment_groups', sql: 'SELECT * FROM installment_groups WHERE "user_id" = ?' },
  { key: 'debt_accounts', table: 'debt_accounts', sql: 'SELECT * FROM debt_accounts WHERE "user_id" = ?' },
  { key: 'debt_items', table: 'debt_items', sql: 'SELECT * FROM debt_items WHERE "user_id" = ?' },
  { key: 'payees', table: 'payees', sql: 'SELECT * FROM payees WHERE "user_id" = ?' },
] as const

export type BootstrapTableKey = (typeof BOOTSTRAP_QUERIES)[number]['key']

export interface BootstrapResult {
  data: Record<BootstrapTableKey, Record<string, unknown>[]> | null
  error: { message: string; code?: string } | null
}

/** Carrega todas as tabelas iniciais do usuário em um único db.batch() (1 round-trip D1) */
export async function runBootstrap(db: D1Database, userId: string): Promise<BootstrapResult> {
  try {
    const results = await db.batch<Record<string, unknown>>(
      BOOTSTRAP_QUERIES.map((q) => db.prepare(q.sql).bind(userId))
    )
    const data = {} as Record<BootstrapTableKey, Record<string, unknown>[]>
    for (let i = 0; i < BOOTSTRAP_QUERIES.length; i++) {
      const { key, table } = BOOTSTRAP_QUERIES[i]
      data[key] = results[i].results.map((r) => normalizeRow(table, r))
    }
    return { data, error: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { data: null, error: { message, code: 'D1_ERROR' } }
  }
}
