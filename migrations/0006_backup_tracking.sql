-- Rastreio incremental para fila paginada de backups automáticos:
-- - needs_backup: flag (0/1) indicando mutações pendentes de snapshot no R2
-- - last_data_change_at: timestamp ISO da última mutação na nuvem (/api/sync/push ou /api/db)
-- - last_backup_at: timestamp ISO do último snapshot concluído com sucesso no R2
-- - last_backup_attempt_at: timestamp ISO da última tentativa (evita poison pill / trava de fila)

ALTER TABLE subscriptions ADD COLUMN needs_backup INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subscriptions ADD COLUMN last_data_change_at TEXT;
ALTER TABLE subscriptions ADD COLUMN last_backup_at TEXT;
ALTER TABLE subscriptions ADD COLUMN last_backup_attempt_at TEXT;

-- Índice parcial enxuto e ordenado sem TEMP B-TREE: contém APENAS assinantes Pro com needs_backup = 1.
-- Quando não há mutações pendentes, o índice fica vazio (0 rows read nas execuções do cron).
CREATE INDEX IF NOT EXISTS idx_subscriptions_backup_queue
  ON subscriptions(needs_backup, last_backup_attempt_at, last_backup_at)
  WHERE needs_backup = 1 AND plan = 'pro';

-- Backfill inicial para assinantes existentes que já possuem dados na nuvem
UPDATE subscriptions
SET needs_backup = 1,
    last_data_change_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE needs_backup = 0
  AND (
    EXISTS (SELECT 1 FROM accounts a WHERE a.user_id = subscriptions.user_id AND a.deleted_at IS NULL)
    OR EXISTS (SELECT 1 FROM categories c WHERE c.user_id = subscriptions.user_id AND c.deleted_at IS NULL)
    OR EXISTS (SELECT 1 FROM debt_accounts d WHERE d.user_id = subscriptions.user_id AND d.deleted_at IS NULL)
  );
