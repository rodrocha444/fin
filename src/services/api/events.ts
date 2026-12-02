// src/services/api/events.ts — Barramento de eventos local para sincronização instantânea
export type TableName =
  | 'accounts'
  | 'category_groups'
  | 'categories'
  | 'budget_months'
  | 'transactions'
  | 'installment_groups'
  | 'debt_accounts'
  | 'debt_items'
  | 'payees'
  | 'all'

export interface DataChangeEventDetail {
  table: TableName
  action?: 'insert' | 'update' | 'delete' | 'upsert' | 'refresh'
  id?: string
}

const syncChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('fin_data_sync') : null

export function notifyDataChanged(table: TableName, action: 'insert' | 'update' | 'delete' | 'upsert' | 'refresh' = 'refresh', id?: string): void {
  syncChannel?.postMessage({ table, action, id })
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<DataChangeEventDetail>('fin_data_changed', {
        detail: { table, action, id },
      })
    )
    window.dispatchEvent(
      new CustomEvent<DataChangeEventDetail>('finplan_data_changed', {
        detail: { table, action, id },
      })
    )
  }
}
