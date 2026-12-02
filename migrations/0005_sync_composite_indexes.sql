-- Índices compostos (user_id, updated_at) para tornar GET /api/sync/pull O(log N + k)
-- e reduzir drasticamente "rows read" no Cloudflare D1 em escala multi-tenant.

CREATE INDEX IF NOT EXISTS idx_accounts_user_updated ON accounts(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_category_groups_user_updated ON category_groups(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_categories_user_updated ON categories(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_budget_months_user_updated ON budget_months(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_transactions_user_updated ON transactions(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_installment_groups_user_updated ON installment_groups(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_scheduled_transactions_user_updated ON scheduled_transactions(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_payees_user_updated ON payees(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_debt_accounts_user_updated ON debt_accounts(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_debt_items_user_updated ON debt_items(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_debt_item_changes_user_updated ON debt_item_changes(user_id, updated_at);
