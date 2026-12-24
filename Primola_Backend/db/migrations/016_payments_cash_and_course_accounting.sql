-- ==============================================================================
-- Migrazione 016: Contabilita Doposcuola per Cassa (D14) & Contabilita Corsi (D15)
-- Puramente additiva con backfill storico idempotente (payment_method = 'STORICO').
-- Tutela D10: non modifica ne cancella users, groups, user_groups.
-- ==============================================================================

-- 1. Estensione colonne esistenti
ALTER TABLE student_monthly_tariffs
    ADD COLUMN IF NOT EXISTS is_paid BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS paid_at DATE;

ALTER TABLE course_installments
    ADD COLUMN IF NOT EXISTS receipt_reference VARCHAR(120);

ALTER TABLE projects
    ADD COLUMN IF NOT EXISTS is_manually_closed BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS closed_at DATE;

-- 2. Registro movimenti di cassa doposcuola
CREATE TABLE IF NOT EXISTS afterschool_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    payment_date DATE NOT NULL,
    payment_method VARCHAR(30) NOT NULL,
    receipt_reference VARCHAR(120),
    total_amount NUMERIC(10,2) NOT NULL CHECK (total_amount > 0),
    notes TEXT DEFAULT '',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_afterschool_payments_date ON afterschool_payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_afterschool_payments_student ON afterschool_payments(student_id);

-- 3. Allocazioni per singola voce coperta dal movimento di cassa
CREATE TABLE IF NOT EXISTS afterschool_payment_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES afterschool_payments(id) ON DELETE CASCADE,
    allocation_type VARCHAR(20) NOT NULL CHECK (allocation_type IN ('PACKAGE', 'EXTRA', 'MEALS')),
    tariff_id UUID REFERENCES student_monthly_tariffs(id) ON DELETE SET NULL,
    ref_year SMALLINT NOT NULL,
    ref_month SMALLINT NOT NULL,
    amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_afterschool_payment_alloc_payment ON afterschool_payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS idx_afterschool_payment_alloc_period ON afterschool_payment_allocations(ref_year, ref_month);
CREATE INDEX IF NOT EXISTS idx_afterschool_payment_alloc_tariff ON afterschool_payment_allocations(tariff_id);

-- 4. Spese per singolo corso (materiali / altro)
CREATE TABLE IF NOT EXISTS course_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    expense_date DATE NOT NULL,
    category VARCHAR(30) NOT NULL DEFAULT 'MATERIALI' CHECK (category IN ('MATERIALI', 'ALTRO')),
    amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
    description TEXT DEFAULT '',
    receipt_reference VARCHAR(120),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_expenses_project ON course_expenses(project_id);
CREATE INDEX IF NOT EXISTS idx_course_expenses_date ON course_expenses(expense_date);

-- 5. Pagamenti effettivi ai docenti per singolo corso
CREATE TABLE IF NOT EXISTS course_teacher_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    payment_date DATE NOT NULL,
    amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
    payment_method VARCHAR(30) NOT NULL,
    receipt_reference VARCHAR(120),
    notes TEXT DEFAULT '',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_teacher_payments_project ON course_teacher_payments(project_id);
CREATE INDEX IF NOT EXISTS idx_course_teacher_payments_user ON course_teacher_payments(user_id);
CREATE INDEX IF NOT EXISTS idx_course_teacher_payments_date ON course_teacher_payments(payment_date);

-- 6. Triggers updated_at
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'set_updated_at') THEN
        DROP TRIGGER IF EXISTS tg_afterschool_payments_updated_at ON afterschool_payments;
        CREATE TRIGGER tg_afterschool_payments_updated_at
        BEFORE UPDATE ON afterschool_payments
        FOR EACH ROW EXECUTE FUNCTION set_updated_at();

        DROP TRIGGER IF EXISTS tg_course_expenses_updated_at ON course_expenses;
        CREATE TRIGGER tg_course_expenses_updated_at
        BEFORE UPDATE ON course_expenses
        FOR EACH ROW EXECUTE FUNCTION set_updated_at();

        DROP TRIGGER IF EXISTS tg_course_teacher_payments_updated_at ON course_teacher_payments;
        CREATE TRIGGER tg_course_teacher_payments_updated_at
        BEFORE UPDATE ON course_teacher_payments
        FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    END IF;
END $$;

-- 7. Backfill storico idempotente (tariffe mensili e saldi pre-v3.3)
DO $$
DECLARE
    rec RECORD;
    new_payment_id UUID;
    eff_date DATE;
BEGIN
    -- Backfill pacchetti mensili pre-esistenti privi di allocazione PACKAGE
    FOR rec IN
        SELECT t.id, t.student_id, t.year, t.month, t.amount_paid, t.paid_at, t.assigned_at
        FROM student_monthly_tariffs t
        WHERE NOT EXISTS (
            SELECT 1 FROM afterschool_payment_allocations a
            WHERE a.tariff_id = t.id AND a.allocation_type = 'PACKAGE'
        )
    LOOP
        eff_date := COALESCE(rec.paid_at, rec.assigned_at::date, CURRENT_DATE);

        UPDATE student_monthly_tariffs
        SET is_paid = true,
            paid_at = eff_date
        WHERE id = rec.id;

        IF rec.amount_paid > 0 THEN
            INSERT INTO afterschool_payments (student_id, payment_date, payment_method, total_amount, notes)
            VALUES (rec.student_id, eff_date, 'STORICO', rec.amount_paid, 'Migrazione storico pre-v3.3')
            RETURNING id INTO new_payment_id;

            INSERT INTO afterschool_payment_allocations (payment_id, allocation_type, tariff_id, ref_year, ref_month, amount)
            VALUES (new_payment_id, 'PACKAGE', rec.id, rec.year, rec.month, rec.amount_paid);
        END IF;
    END LOOP;

    -- Backfill saldi extra pre-esistenti
    FOR rec IN
        SELECT s.id, s.student_id, s.year, s.month, s.extra_days_total, s.extra_paid_at, s.updated_at
        FROM student_monthly_settlements s
        WHERE s.extra_paid = true
          AND s.extra_days_total > 0
          AND NOT EXISTS (
              SELECT 1 FROM afterschool_payment_allocations a
              JOIN afterschool_payments p ON p.id = a.payment_id
              WHERE p.student_id = s.student_id
                AND a.ref_year = s.year
                AND a.ref_month = s.month
                AND a.allocation_type = 'EXTRA'
          )
    LOOP
        eff_date := COALESCE(rec.extra_paid_at::date, rec.updated_at::date, CURRENT_DATE);

        INSERT INTO afterschool_payments (student_id, payment_date, payment_method, total_amount, notes)
        VALUES (rec.student_id, eff_date, 'STORICO', rec.extra_days_total, 'Migrazione storico pre-v3.3')
        RETURNING id INTO new_payment_id;

        INSERT INTO afterschool_payment_allocations (payment_id, allocation_type, tariff_id, ref_year, ref_month, amount)
        VALUES (new_payment_id, 'EXTRA', NULL, rec.year, rec.month, rec.extra_days_total);
    END LOOP;

    -- Backfill saldi pasti pre-esistenti
    FOR rec IN
        SELECT s.id, s.student_id, s.year, s.month, s.meals_total, s.meals_paid_at, s.updated_at
        FROM student_monthly_settlements s
        WHERE s.meals_paid = true
          AND s.meals_total > 0
          AND NOT EXISTS (
              SELECT 1 FROM afterschool_payment_allocations a
              JOIN afterschool_payments p ON p.id = a.payment_id
              WHERE p.student_id = s.student_id
                AND a.ref_year = s.year
                AND a.ref_month = s.month
                AND a.allocation_type = 'MEALS'
          )
    LOOP
        eff_date := COALESCE(rec.meals_paid_at::date, rec.updated_at::date, CURRENT_DATE);

        INSERT INTO afterschool_payments (student_id, payment_date, payment_method, total_amount, notes)
        VALUES (rec.student_id, eff_date, 'STORICO', rec.meals_total, 'Migrazione storico pre-v3.3')
        RETURNING id INTO new_payment_id;

        INSERT INTO afterschool_payment_allocations (payment_id, allocation_type, tariff_id, ref_year, ref_month, amount)
        VALUES (new_payment_id, 'MEALS', NULL, rec.year, rec.month, rec.meals_total);
    END LOOP;
END $$;
