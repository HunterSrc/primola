-- ============================================================================
-- Migrazione 019: Aggiunta Indirizzo e Luogo di Residenza su students
-- ============================================================================
ALTER TABLE students
    ADD COLUMN IF NOT EXISTS indirizzo_residenza VARCHAR(255) DEFAULT '',
    ADD COLUMN IF NOT EXISTS luogo_residenza VARCHAR(150) DEFAULT '';
