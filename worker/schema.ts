// worker/schema.ts — Whitelist de tabelas/colunas (substitui RLS + tipos do PostgREST)

export const TABLES: Record<string, string[]> = {
  accounts: ['id', 'user_id', 'created_at', 'updated_at', 'name', 'type', 'initial_balance', 'credit_limit', 'statement_closing_day', 'payment_due_day', 'color', 'icon', 'is_active', 'deleted_at'],
  category_groups: ['id', 'user_id', 'created_at', 'updated_at', 'name', 'type', 'sort_order', 'is_hidden', 'is_system', 'deleted_at'],
  categories: ['id', 'user_id', 'created_at', 'updated_at', 'group_id', 'name', 'sort_order', 'is_hidden', 'deleted_at'],
  budget_months: ['id', 'user_id', 'created_at', 'updated_at', 'month', 'category_id', 'budget_type', 'budgeted', 'activity', 'available', 'deleted_at'],
  transactions: ['id', 'user_id', 'created_at', 'updated_at', 'account_id', 'date', 'amount', 'payee', 'category_id', 'notes', 'cleared', 'type', 'transfer_account_id', 'transfer_transaction_id', 'installment_group_id', 'installment_number', 'installment_total', 'split_group_id', 'is_scheduled_projection', 'scheduled_id', 'deleted_at'],
  installment_groups: ['id', 'user_id', 'created_at', 'updated_at', 'description', 'total_amount', 'installment_count', 'installment_amount', 'start_date', 'account_id', 'category_id', 'deleted_at'],
  scheduled_transactions: ['id', 'user_id', 'created_at', 'updated_at', 'account_id', 'amount', 'payee', 'category_id', 'type', 'transfer_account_id', 'frequency', 'next_date', 'end_date', 'notes', 'is_active', 'deleted_at'],
  payees: ['id', 'user_id', 'created_at', 'updated_at', 'name', 'default_category_id', 'deleted_at'],
  debt_accounts: ['id', 'user_id', 'created_at', 'updated_at', 'name', 'phone', 'notes', 'color', 'is_active', 'deleted_at'],
  debt_items: ['id', 'user_id', 'created_at', 'updated_at', 'debt_account_id', 'description', 'type', 'amount', 'due_date', 'settled_date', 'status', 'notes', 'installment_group_id', 'installment_number', 'installment_total', 'total_amount', 'deleted_at'],
  debt_item_changes: ['id', 'user_id', 'created_at', 'updated_at', 'debt_item_id', 'previous_amount', 'new_amount', 'changed_at', 'notes', 'deleted_at'],
}

export const BOOLEAN_COLUMNS: Record<string, string[]> = {
  accounts: ['is_active'],
  category_groups: ['is_hidden', 'is_system'],
  categories: ['is_hidden'],
  transactions: ['cleared', 'is_scheduled_projection'],
  scheduled_transactions: ['is_active'],
  debt_accounts: ['is_active'],
}
