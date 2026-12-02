-- Adiciona soft-delete (deleted_at) em debt_item_changes para paridade com todas as demais tabelas no sync local-first.
ALTER TABLE debt_item_changes ADD COLUMN deleted_at TEXT;
