// src/services/api/client.ts — Obtenção do cliente de dados (Worker/D1) para API
import { getDbClient, type DbClient } from '@/services/db'
import type { Database, Tables } from '@/types/database.types'

export type PublicTableName = keyof Database['public']['Tables']

/** Retorna o cliente de dados para operações de API (isolamento por usuário feito no Worker). */
export function getClient(): DbClient {
  return getDbClient()
}

/**
 * Busca todos os registros de uma tabela em uma única consulta no D1.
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query: any = client.from(table).select('*')
  if (options?.orderBy) {
    query = query.order(options.orderBy, { ascending: options.ascending ?? true })
  }

  const { data, error } = await query
  if (error) throw new Error(`${table}: ${error.message}`)

  return (data ?? []) as Tables<T>[]
}
