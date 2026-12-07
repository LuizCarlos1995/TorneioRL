-- Guarda a premiação de ranking já aplicada para a sessão atual do torneio,
-- permitindo desfazê-la/recalculá-la se o resultado mudar.
ALTER TABLE tournaments ADD COLUMN awarded_points JSON NULL
