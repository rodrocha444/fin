// src/services/api/client.ts — Obtenção do cliente Supabase para API
import { getSupabaseClient } from '@/services/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, Tables } from '@/types/database.types'

export type PublicTableName = keyof Database['public']['Tables']

const DEFAULT_PAGE_SIZE = 1000

/**
 * Retorna o cliente Supabase para operações de API.
 * O cliente não carrega o tipo Database diretamente aqui para compatibilidade
 * com as funções de mutação (insert/update) que recebem objetos genéricos dos
 * conversores *ToRow(). A tipagem do schema é feita nos conversores rowTo*()
 * via Tables<'tabela'> importado de @/types/database.types.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getClient(): SupabaseClient<any> {
  const client = getSupabaseClient()
  if (!client) {
    throw new Error('Supabase não configurado. Por favor, configure as credenciais nas Configurações.')
  }
  return client
}

/**
 * Busca todos os registros de uma tabela do Supabase paginando em blocos de 1.000
 * para contornar o limite padrão de linhas (max_rows) do PostgREST.
 * Retorna [] se o cliente Supabase não estiver configurado.
 */
export async function fetchAllRows<T extends PublicTableName>(
  table: T,
  options?: {
    orderBy?: string
    ascending?: boolean
    pageSize?: number
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    client?: SupabaseClient<any> | null
  }
): Promise<Tables<T>[]> {
  const client = options?.client !== undefined ? options.client : getSupabaseClient()
  if (!client) return []

  const pageSize = options?.pageSize ?? DEFAULT_PAGE_SIZE
  const orderBy = options?.orderBy
  const ascending = options?.ascending ?? true
  const all: Tables<T>[] = []
  let from = 0

  while (true) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query: any = (client as SupabaseClient<any>).from(table).select('*')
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
