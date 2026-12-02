// src/services/db.ts — Cliente de dados Local-First (IndexedDB via Dexie)
// Expõe a mesma superfície do query builder (from/select/insert/update/upsert/delete + filtros),
// executando todas as leituras e escritas localmente com soft-delete e outbox para sync cloud (Pro).
import { authClient } from '@/services/authClient'
import { runLocalQuery, requestPersistentStorage, type LocalQuerySpec } from '@/services/localDb'

export interface DbError {
  message: string
  code?: string
}

export interface DbResult<T = any> {
  data: T
  error: DbError | null
  count?: number | null
}

type Spec = LocalQuerySpec

export const BACKEND_CONFIG = { url: '/api' } as const

/** Backend sempre disponível (mesma origem) */
export function getBackendConfig() {
  return BACKEND_CONFIG
}

export class QueryBuilder<T = any[]> implements PromiseLike<DbResult<T>> {
  private spec: Spec

  constructor(table: string) {
    this.spec = { table, op: 'select', filters: [], order: [] }
  }

  select(columns = '*', opts?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }) {
    if (this.spec.op === 'select') this.spec.columns = columns
    else this.spec.returning = true
    if (opts?.count) this.spec.count = true
    if (opts?.head) this.spec.head = true
    return this
  }
  insert(values: unknown) {
    this.spec.op = 'insert'
    this.spec.values = values
    return this
  }
  update(values: unknown) {
    this.spec.op = 'update'
    this.spec.values = values
    return this
  }
  upsert(values: unknown, opts?: { onConflict?: string }) {
    this.spec.op = 'upsert'
    this.spec.values = values
    this.spec.onConflict = opts?.onConflict
    return this
  }
  delete() {
    this.spec.op = 'delete'
    return this
  }

  private cond(col: string, op: string, val: unknown, negate = false) {
    this.spec.filters.push({ kind: 'cond', col, op, val, negate })
    return this
  }
  eq(col: string, val: unknown) { return this.cond(col, 'eq', val) }
  neq(col: string, val: unknown) { return this.cond(col, 'neq', val) }
  gt(col: string, val: unknown) { return this.cond(col, 'gt', val) }
  gte(col: string, val: unknown) { return this.cond(col, 'gte', val) }
  lt(col: string, val: unknown) { return this.cond(col, 'lt', val) }
  lte(col: string, val: unknown) { return this.cond(col, 'lte', val) }
  like(col: string, val: string) { return this.cond(col, 'like', val) }
  ilike(col: string, val: string) { return this.cond(col, 'ilike', val) }
  in(col: string, vals: unknown[]) { return this.cond(col, 'in', vals) }
  is(col: string, val: unknown) { return this.cond(col, 'is', val) }
  not(col: string, op: string, val: unknown) { return this.cond(col, op, val, true) }
  or(expr: string) {
    this.spec.filters.push({ kind: 'or', expr })
    return this
  }
  filter(col: string, op: string, val: unknown) { return this.cond(col, op, val) }
  match(obj: Record<string, unknown>) {
    for (const [k, v] of Object.entries(obj)) this.eq(k, v)
    return this
  }

  order(column: string, opts?: { ascending?: boolean }) {
    this.spec.order.push({ column, ascending: opts?.ascending ?? true })
    return this
  }
  limit(n: number) {
    this.spec.limit = n
    return this
  }
  range(from: number, to: number) {
    this.spec.range = [from, to]
    return this
  }
  single(): QueryBuilder<any> {
    this.spec.single = 'single'
    if (this.spec.op !== 'select') this.spec.returning = true
    return this as QueryBuilder<any>
  }
  maybeSingle(): QueryBuilder<any> {
    this.spec.single = 'maybe'
    if (this.spec.op !== 'select') this.spec.returning = true
    return this as QueryBuilder<any>
  }

  private async execute(): Promise<DbResult<T>> {
    void requestPersistentStorage()
    return runLocalQuery<T>(this.spec)
  }

  then<R1 = DbResult<T>, R2 = never>(
    onfulfilled?: ((value: DbResult<T>) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null
  ): PromiseLike<R1 | R2> {
    return this.execute().then(onfulfilled, onrejected)
  }
}

export interface DbClient {
  from(table: string): QueryBuilder
  auth: {
    getSession(): Promise<{ data: { session: { user: { id: string } } | null } }>
  }
}

let cachedAuthUserId: string | null | undefined = undefined

/** Sincroniza em memória o userId ativo (evita requests HTTP repetidos em getSession()). */
export function setActiveAuthUserId(userId: string | null): void {
  cachedAuthUserId = userId
}

const client: DbClient = {
  from: (table) => new QueryBuilder(table),
  auth: {
    async getSession() {
      if (cachedAuthUserId !== undefined) {
        return { data: { session: cachedAuthUserId ? { user: { id: cachedAuthUserId } } : null } }
      }
      try {
        const { data } = await authClient.getSession()
        const id = data?.user?.id ?? null
        cachedAuthUserId = id
        return { data: { session: id ? { user: { id } } : null } }
      } catch {
        cachedAuthUserId = null
        return { data: { session: null } }
      }
    },
  },
}

/** Retorna o cliente de dados (sempre disponível) */
export function getDbClient(): DbClient {
  return client
}
