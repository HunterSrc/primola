-- ==============================================================================
-- Migrazione 018: Go-Live Fixes, Audit Log & Bacheca Comunicazioni (D19-D21)
-- Puramente additiva e idempotente, con normalizzazione non distruttiva.
-- Tutela D10: non modifica ne cancella users, groups, user_groups.
-- ==============================================================================

-- 1. Riferimento ricevuta su spese doposcuola
ALTER TABLE afterschool_expenses
    ADD COLUMN IF NOT EXISTS receipt_reference VARCHAR(120);

-- 2. Campi sicurezza password e stato DISABLED su users (tutela D10)
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS password_reset_requested_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;

-- Se esiste un vincolo CHECK su users.status, lo aggiorna per consentire anche 'DISABLED'
DO $$
DECLARE
    chk RECORD;
BEGIN
    FOR chk IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'users'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%status%'
    LOOP
        EXECUTE format('ALTER TABLE users DROP CONSTRAINT IF EXISTS %I', chk.conname);
    END LOOP;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'users'
          AND c.conname = 'chk_users_status'
    ) THEN
        ALTER TABLE users
            ADD CONSTRAINT chk_users_status
            CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'DISABLED'));
    END IF;
END $$;

-- 3. Normalizzazione Tessera ARCI su students e course_students (D16):
--    scadenza fissa YYYY-09-30 e anno sociale (YYYY-1)/YYYY (mese <= 9) o YYYY/(YYYY+1) (mese >= 10)
UPDATE students
SET
    anno_tessera_arci = CASE
        WHEN data_scadenza_tessera IS NOT NULL THEN
            CASE
                WHEN EXTRACT(MONTH FROM data_scadenza_tessera) <= 9 THEN
                    (EXTRACT(YEAR FROM data_scadenza_tessera)::int - 1)::text || '/' || EXTRACT(YEAR FROM data_scadenza_tessera)::int::text
                ELSE
                    EXTRACT(YEAR FROM data_scadenza_tessera)::int::text || '/' || (EXTRACT(YEAR FROM data_scadenza_tessera)::int + 1)::text
            END
        WHEN anno_tessera_arci ~ '^\d{4}/\d{4}$' THEN anno_tessera_arci
        WHEN EXTRACT(MONTH FROM CURRENT_DATE) <= 9 THEN
            (EXTRACT(YEAR FROM CURRENT_DATE)::int - 1)::text || '/' || EXTRACT(YEAR FROM CURRENT_DATE)::int::text
        ELSE
            EXTRACT(YEAR FROM CURRENT_DATE)::int::text || '/' || (EXTRACT(YEAR FROM CURRENT_DATE)::int + 1)::text
    END,
    data_scadenza_tessera = CASE
        WHEN data_scadenza_tessera IS NOT NULL THEN
            CASE
                WHEN EXTRACT(MONTH FROM data_scadenza_tessera) <= 9 THEN
                    make_date(EXTRACT(YEAR FROM data_scadenza_tessera)::int, 9, 30)
                ELSE
                    make_date(EXTRACT(YEAR FROM data_scadenza_tessera)::int + 1, 9, 30)
            END
        WHEN anno_tessera_arci ~ '^\d{4}/\d{4}$' THEN
            make_date(split_part(anno_tessera_arci, '/', 2)::int, 9, 30)
        WHEN EXTRACT(MONTH FROM CURRENT_DATE) <= 9 THEN
            make_date(EXTRACT(YEAR FROM CURRENT_DATE)::int, 9, 30)
        ELSE
            make_date(EXTRACT(YEAR FROM CURRENT_DATE)::int + 1, 9, 30)
    END
WHERE possiede_tessera = true;

UPDATE course_students
SET
    anno_tessera_arci = CASE
        WHEN data_scadenza_tessera IS NOT NULL THEN
            CASE
                WHEN EXTRACT(MONTH FROM data_scadenza_tessera) <= 9 THEN
                    (EXTRACT(YEAR FROM data_scadenza_tessera)::int - 1)::text || '/' || EXTRACT(YEAR FROM data_scadenza_tessera)::int::text
                ELSE
                    EXTRACT(YEAR FROM data_scadenza_tessera)::int::text || '/' || (EXTRACT(YEAR FROM data_scadenza_tessera)::int + 1)::text
            END
        WHEN anno_tessera_arci ~ '^\d{4}/\d{4}$' THEN anno_tessera_arci
        WHEN EXTRACT(MONTH FROM CURRENT_DATE) <= 9 THEN
            (EXTRACT(YEAR FROM CURRENT_DATE)::int - 1)::text || '/' || EXTRACT(YEAR FROM CURRENT_DATE)::int::text
        ELSE
            EXTRACT(YEAR FROM CURRENT_DATE)::int::text || '/' || (EXTRACT(YEAR FROM CURRENT_DATE)::int + 1)::text
    END,
    data_scadenza_tessera = CASE
        WHEN data_scadenza_tessera IS NOT NULL THEN
            CASE
                WHEN EXTRACT(MONTH FROM data_scadenza_tessera) <= 9 THEN
                    make_date(EXTRACT(YEAR FROM data_scadenza_tessera)::int, 9, 30)
                ELSE
                    make_date(EXTRACT(YEAR FROM data_scadenza_tessera)::int + 1, 9, 30)
            END
        WHEN anno_tessera_arci ~ '^\d{4}/\d{4}$' THEN
            make_date(split_part(anno_tessera_arci, '/', 2)::int, 9, 30)
        WHEN EXTRACT(MONTH FROM CURRENT_DATE) <= 9 THEN
            make_date(EXTRACT(YEAR FROM CURRENT_DATE)::int, 9, 30)
        ELSE
            make_date(EXTRACT(YEAR FROM CURRENT_DATE)::int + 1, 9, 30)
    END
WHERE possiede_tessera = true;

-- 4. Riallineamento movimenti backfill STORICO (migrazione pre-v3.3) su allocazioni PACKAGE
UPDATE afterschool_payments p
SET payment_date = make_date(a.ref_year::int, a.ref_month::int, 1)
FROM afterschool_payment_allocations a
WHERE a.payment_id = p.id
  AND a.allocation_type = 'PACKAGE'
  AND p.payment_method = 'STORICO'
  AND p.notes = 'Migrazione storico pre-v3.3'
  AND (
      EXTRACT(YEAR FROM p.payment_date)::int <> a.ref_year
      OR EXTRACT(MONTH FROM p.payment_date)::int <> a.ref_month
  );

UPDATE student_monthly_tariffs t
SET paid_at = make_date(a.ref_year::int, a.ref_month::int, 1)
FROM afterschool_payment_allocations a
JOIN afterschool_payments p ON p.id = a.payment_id
WHERE a.tariff_id = t.id
  AND a.allocation_type = 'PACKAGE'
  AND p.payment_method = 'STORICO'
  AND p.notes = 'Migrazione storico pre-v3.3'
  AND (
      t.paid_at IS NULL
      OR EXTRACT(YEAR FROM t.paid_at)::int <> a.ref_year
      OR EXTRACT(MONTH FROM t.paid_at)::int <> a.ref_month
  );

-- 5. Precaricamento idempotente vacanze scolastiche 2026/2027 in closure_days
--    Esclusi weekend e festivita nazionali italiane (25/12, 26/12, 01/01, Pasqua 28/03/2027, Pasquetta 29/03/2027)
INSERT INTO closure_days (date, title, notes)
VALUES
    ('2026-12-23', 'Vacanze Natalizie 2026/2027', 'Chiusura scolastica natalizia'),
    ('2026-12-24', 'Vacanze Natalizie 2026/2027', 'Chiusura scolastica natalizia'),
    ('2026-12-28', 'Vacanze Natalizie 2026/2027', 'Chiusura scolastica natalizia'),
    ('2026-12-29', 'Vacanze Natalizie 2026/2027', 'Chiusura scolastica natalizia'),
    ('2026-12-30', 'Vacanze Natalizie 2026/2027', 'Chiusura scolastica natalizia'),
    ('2026-12-31', 'Vacanze Natalizie 2026/2027', 'Chiusura scolastica natalizia'),
    ('2027-01-04', 'Vacanze Natalizie 2026/2027', 'Chiusura scolastica natalizia'),
    ('2027-01-05', 'Vacanze Natalizie 2026/2027', 'Chiusura scolastica natalizia'),
    ('2027-03-25', 'Vacanze Pasquali 2027', 'Chiusura scolastica pasquale'),
    ('2027-03-26', 'Vacanze Pasquali 2027', 'Chiusura scolastica pasquale'),
    ('2027-03-30', 'Vacanze Pasquali 2027', 'Chiusura scolastica pasquale')
ON CONFLICT (date) DO NOTHING;

-- 6. Registro Audit Log (D19)
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_name VARCHAR(150),
    actor_role VARCHAR(30),
    entity_type VARCHAR(50) NOT NULL,
    entity_id VARCHAR(100),
    action VARCHAR(40) NOT NULL,
    summary TEXT NOT NULL,
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_user_id);

-- 7. Bacheca Comunicazioni & Presa Visione (D20)
CREATE TABLE IF NOT EXISTS board_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID REFERENCES users(id) ON DELETE SET NULL,
    target_scope VARCHAR(30) NOT NULL CHECK (target_scope IN ('ALL_STAFF', 'OFFICE_ONLY', 'SINGLE_USER', 'SHIFT_DATE')),
    target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    target_shift_date DATE,
    title VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    workflow_status VARCHAR(20) NOT NULL DEFAULT 'DA_GESTIRE' CHECK (workflow_status IN ('INFO', 'DA_GESTIRE', 'RISOLTO')),
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_board_messages_scope ON board_messages(target_scope);
CREATE INDEX IF NOT EXISTS idx_board_messages_target_user ON board_messages(target_user_id);
CREATE INDEX IF NOT EXISTS idx_board_messages_shift_date ON board_messages(target_shift_date);
CREATE INDEX IF NOT EXISTS idx_board_messages_status ON board_messages(workflow_status);
CREATE INDEX IF NOT EXISTS idx_board_messages_created_at ON board_messages(created_at DESC);

CREATE TABLE IF NOT EXISTS board_message_reads (
    message_id UUID REFERENCES board_messages(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    read_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (message_id, user_id)
);

-- 8. Trigger updated_at su board_messages
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'set_updated_at') THEN
        DROP TRIGGER IF EXISTS tg_board_messages_updated_at ON board_messages;
        CREATE TRIGGER tg_board_messages_updated_at
        BEFORE UPDATE ON board_messages
        FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    END IF;
END $$;
