-- Tabelas do Fin (D1). user_id referencia "user"(id) do Better Auth; isolamento feito no Worker.

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name TEXT NOT NULL, type TEXT NOT NULL, initial_balance REAL NOT NULL DEFAULT 0, credit_limit REAL, statement_closing_day INTEGER, payment_due_day INTEGER, color TEXT NOT NULL DEFAULT '#6366f1', icon TEXT NOT NULL DEFAULT 'bank', is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_accounts_updated_at ON accounts(updated_at);

CREATE TABLE IF NOT EXISTS category_groups (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name TEXT NOT NULL, type TEXT, sort_order INTEGER NOT NULL DEFAULT 0, is_hidden INTEGER NOT NULL DEFAULT 0, is_system INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_category_groups_user_id ON category_groups(user_id);
CREATE INDEX IF NOT EXISTS idx_category_groups_updated_at ON category_groups(updated_at);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, is_hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id);
CREATE INDEX IF NOT EXISTS idx_categories_updated_at ON categories(updated_at);

CREATE TABLE IF NOT EXISTS budget_months (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  month TEXT NOT NULL, category_id TEXT NOT NULL, budget_type TEXT NOT NULL DEFAULT 'cash', budgeted REAL NOT NULL DEFAULT 0, activity REAL NOT NULL DEFAULT 0, available REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_budget_months_user_id ON budget_months(user_id);
CREATE INDEX IF NOT EXISTS idx_budget_months_updated_at ON budget_months(updated_at);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL, date TEXT NOT NULL, amount REAL NOT NULL, payee TEXT NOT NULL DEFAULT '', category_id TEXT, notes TEXT, cleared INTEGER NOT NULL DEFAULT 0, type TEXT NOT NULL DEFAULT 'expense', transfer_account_id TEXT, transfer_transaction_id TEXT, installment_group_id TEXT, installment_number INTEGER, installment_total INTEGER, split_group_id TEXT, is_scheduled_projection INTEGER NOT NULL DEFAULT 0, scheduled_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_updated_at ON transactions(updated_at);

CREATE TABLE IF NOT EXISTS installment_groups (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  description TEXT NOT NULL, total_amount REAL NOT NULL, installment_count INTEGER NOT NULL, installment_amount REAL NOT NULL, start_date TEXT NOT NULL, account_id TEXT NOT NULL, category_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_installment_groups_user_id ON installment_groups(user_id);
CREATE INDEX IF NOT EXISTS idx_installment_groups_updated_at ON installment_groups(updated_at);

CREATE TABLE IF NOT EXISTS scheduled_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL, amount REAL NOT NULL, payee TEXT NOT NULL, category_id TEXT, type TEXT NOT NULL DEFAULT 'expense', transfer_account_id TEXT, frequency TEXT NOT NULL DEFAULT 'monthly', next_date TEXT NOT NULL, end_date TEXT, notes TEXT, is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_scheduled_transactions_user_id ON scheduled_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_scheduled_transactions_updated_at ON scheduled_transactions(updated_at);

CREATE TABLE IF NOT EXISTS payees (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name TEXT NOT NULL, default_category_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_payees_user_id ON payees(user_id);
CREATE INDEX IF NOT EXISTS idx_payees_updated_at ON payees(updated_at);

CREATE TABLE IF NOT EXISTS debt_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name TEXT NOT NULL, phone TEXT, notes TEXT, color TEXT DEFAULT '#6366f1', is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_debt_accounts_user_id ON debt_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_debt_accounts_updated_at ON debt_accounts(updated_at);

CREATE TABLE IF NOT EXISTS debt_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  debt_account_id TEXT NOT NULL, description TEXT NOT NULL, type TEXT NOT NULL, amount REAL NOT NULL, due_date TEXT, settled_date TEXT, status TEXT NOT NULL DEFAULT 'pending', notes TEXT, installment_group_id TEXT, installment_number INTEGER, installment_total INTEGER, total_amount REAL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_debt_items_user_id ON debt_items(user_id);
CREATE INDEX IF NOT EXISTS idx_debt_items_updated_at ON debt_items(updated_at);

CREATE TABLE IF NOT EXISTS debt_item_changes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  debt_item_id TEXT NOT NULL, previous_amount REAL NOT NULL, new_amount REAL NOT NULL, changed_at TEXT NOT NULL, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_debt_item_changes_user_id ON debt_item_changes(user_id);
CREATE INDEX IF NOT EXISTS idx_debt_item_changes_updated_at ON debt_item_changes(updated_at);

CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, date);
CREATE INDEX IF NOT EXISTS idx_budget_months_user_month ON budget_months(user_id, month);
CREATE INDEX IF NOT EXISTS idx_debt_item_changes_item ON debt_item_changes(debt_item_id);
