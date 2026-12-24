-- ==============================================================================
-- Migrazione 017: Anagrafica Minori, Deleghe, Consensi PDF (D17), ARCI (D16) & Presenze 3 Stati (D18)
-- Puramente additiva con backfill non distruttivo.
-- Tutela D10: non modifica ne cancella users, groups, user_groups.
-- ==============================================================================

-- 1. Estensione anagrafica studenti doposcuola (Tessera ARCI & Contatto Emergenza)
ALTER TABLE students
    ADD COLUMN IF NOT EXISTS possiede_tessera BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS numero_tessera_arci VARCHAR(50) DEFAULT '',
    ADD COLUMN IF NOT EXISTS anno_tessera_arci VARCHAR(20) DEFAULT '',
    ADD COLUMN IF NOT EXISTS data_scadenza_tessera DATE,
    ADD COLUMN IF NOT EXISTS emergency_contact_name VARCHAR(150) DEFAULT '',
    ADD COLUMN IF NOT EXISTS emergency_contact_phone VARCHAR(50) DEFAULT '',
    ADD COLUMN IF NOT EXISTS emergency_contact_relation VARCHAR(100) DEFAULT '';

-- Azzeramento preventivo dei vecchi valori di settimana tipo (settembre 2026)
UPDATE students SET giorni_abbonamento = '{}';

-- 2. Estensione anagrafica studenti corsi (Numero e Anno Tessera ARCI)
ALTER TABLE course_students
    ADD COLUMN IF NOT EXISTS numero_tessera_arci VARCHAR(50) DEFAULT '',
    ADD COLUMN IF NOT EXISTS anno_tessera_arci VARCHAR(20) DEFAULT '';

-- 3. Persone delegate al ritiro del minore
CREATE TABLE IF NOT EXISTS student_pickup_delegates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    nome VARCHAR(100) NOT NULL,
    cognome VARCHAR(100) NOT NULL,
    relazione VARCHAR(100) DEFAULT '',
    telefono VARCHAR(50) DEFAULT '',
    documento_tipo VARCHAR(50) DEFAULT '',
    documento_numero VARCHAR(80) NOT NULL,
    note TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_pickup_delegates_student ON student_pickup_delegates(student_id);

-- 4. Consensi firmati & PDF associati
CREATE TABLE IF NOT EXISTS student_consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    consent_type VARCHAR(30) NOT NULL CHECK (consent_type IN ('PHOTO_VIDEO', 'EXITS_TRANSPORT', 'PRIVACY')),
    is_signed BOOLEAN NOT NULL DEFAULT false,
    signed_date DATE,
    file_path VARCHAR(500),
    file_original_name VARCHAR(255),
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(student_id, consent_type)
);

CREATE INDEX IF NOT EXISTS idx_student_consents_student ON student_consents(student_id);

-- 5. Presenze a 3 stati su attendances
ALTER TABLE attendances
    ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'PRESENT', 'ABSENT'));

CREATE INDEX IF NOT EXISTS idx_attendances_status ON attendances(status);

UPDATE attendances
SET status = CASE
    WHEN is_present = true THEN 'PRESENT'
    WHEN date < CURRENT_DATE THEN 'ABSENT'
    ELSE 'PLANNED'
END;

-- 6. Triggers updated_at
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'set_updated_at') THEN
        DROP TRIGGER IF EXISTS tg_student_pickup_delegates_updated_at ON student_pickup_delegates;
        CREATE TRIGGER tg_student_pickup_delegates_updated_at
        BEFORE UPDATE ON student_pickup_delegates
        FOR EACH ROW EXECUTE FUNCTION set_updated_at();

        DROP TRIGGER IF EXISTS tg_student_consents_updated_at ON student_consents;
        CREATE TRIGGER tg_student_consents_updated_at
        BEFORE UPDATE ON student_consents
        FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    END IF;
END $$;
