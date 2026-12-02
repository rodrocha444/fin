-- Tabela de assinaturas/planos (Free vs Pro).
-- Usuários já cadastrados antes desta migration recebem plano Pro automaticamente (early adopters).

CREATE TABLE IF NOT EXISTS subscriptions (
  user_id TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'active',
  provider TEXT,
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  current_period_end TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_plan_status ON subscriptions(plan, status);

INSERT OR IGNORE INTO subscriptions (user_id, plan, status, provider)
SELECT id, 'pro', 'active', 'legacy'
FROM "user";
