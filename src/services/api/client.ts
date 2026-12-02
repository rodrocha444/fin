// src/services/api/client.ts — Obtenção do cliente de dados (Worker/D1) para API
import { getDbClient, type DbClient } from '@/services/db'
import type { Database, Tables } from '@/types/database.types'

export type PublicTableName = keyof Database['public']['Tables']

const DEFAULT_PAGE_SIZE = 1000

/** Retorna o cliente de dados para operações de API (isolamento por usuário feito no Worker). */
export function getClient(): DbClient {
  return getDbClient()
}

/**
 * Busca todos os registros de uma tabela paginando em blocos de 1.000.
 */
export async function fetchAllRows<T extends PublicTableName>(
  table: T,
  options?: {
    orderBy?: string
    ascending?: boolean
    pageSize?: number
    client?: DbClient | null
  }
): Promise<Tables<T>[]> {
  const client = options?.client !== undefined ? options.client : getDbClient()
  if (!client) return []

  const pageSize = options?.pageSize ?? DEFAULT_PAGE_SIZE
  const orderBy = options?.orderBy
  const ascending = options?.ascending ?? true
  const all: Tables<T>[] = []
  let from = 0

  while (true) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query: any = client.from(table).select('*')
    if (orderBy && orderBy !== 'id') {
      query = query.order(orderBy, { ascending })
    }
    query = query.order('id', { ascending: true }).range(from, from + pageSize - 1)

    const { data, error } = await query
    if (error) throw new Error(`${table}: ${error.message}`)

    const rows = (data ?? []) as Tables<T>[]
    all.push(...rows)
    if (rows.length < pageSize) break
    from += pageSize
  }

  return all
}
