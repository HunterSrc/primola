-- ==========================================
-- DDL SCRIPT: Schema Primola DB
-- ==========================================

-- Abilitiamo estensioni necessarie se non già attive (gen_random_uuid() è nativo dalla v13, ma l'estensione pgcrypto è best practice per retrocompatibilità in alcuni scenari)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enum per i ruoli
CREATE TYPE user_role AS ENUM ('ADMIN', 'STAFF');

-- ==========================================
-- Funzione Automatica per Updated_At
-- ==========================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ==========================================
-- TABELLA: users
-- ==========================================
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    nome VARCHAR(100) NOT NULL,
    cognome VARCHAR(100),
    role VARCHAR(50) NOT NULL DEFAULT 'STAFF',
    status VARCHAR(20) NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'DISABLED')),
    password_reset_requested_at TIMESTAMPTZ,
    must_change_password BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ==========================================
-- TABELLA: students
-- ==========================================
CREATE TABLE students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(100) NOT NULL,
    cognome VARCHAR(100) NOT NULL,
    data_nascita DATE NOT NULL,
    luogo_nascita VARCHAR(150) NOT NULL,
    residenza VARCHAR(200) NOT NULL,
    indirizzo_residenza VARCHAR(255) DEFAULT '',
    luogo_residenza VARCHAR(150) DEFAULT '',
    scuola VARCHAR(150) NOT NULL,
    classe VARCHAR(50) DEFAULT '',
    allergeni_note TEXT DEFAULT '',
    vaccinazioni_note TEXT DEFAULT '',
    possiede_tessera BOOLEAN NOT NULL DEFAULT false,
    numero_tessera_arci VARCHAR(50) DEFAULT '',
    anno_tessera_arci VARCHAR(20) DEFAULT '',
    data_scadenza_tessera DATE,
    emergency_contact_name VARCHAR(150) DEFAULT '',
    emergency_contact_phone VARCHAR(50) DEFAULT '',
    emergency_contact_relation VARCHAR(100) DEFAULT '',
    -- 1=Lunedì, 2=Martedì ... 7=Domenica. Si usa smallint per ottimizzazione
    giorni_abbonamento SMALLINT[] NOT NULL DEFAULT '{}',
    giorni_mensa SMALLINT[] NOT NULL DEFAULT '{}',
    -- Numero pasti settimanali spettanti: non può superare i giorni di abbonamento
    pasti_settimanali SMALLINT NOT NULL DEFAULT 0,
    CONSTRAINT chk_pasti_settimanali
        CHECK (pasti_settimanali >= 0 AND pasti_settimanali <= cardinality(giorni_abbonamento)),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_students_updated_at
BEFORE UPDATE ON students
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Indici GIN per ricerca veloce all'interno degli array
CREATE INDEX idx_students_giorni_abbonamento ON students USING GIN (giorni_abbonamento);
CREATE INDEX idx_students_giorni_mensa ON students USING GIN (giorni_mensa);

-- ==========================================
-- TABELLA: tutors
-- ==========================================
CREATE TABLE tutors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL,
    nome VARCHAR(100) NOT NULL,
    cognome VARCHAR(100) NOT NULL,
    residenza VARCHAR(200) NOT NULL DEFAULT 'N/D',
    telefono VARCHAR(50) NOT NULL,
    email VARCHAR(150) DEFAULT '',
    is_main_contact BOOLEAN NOT NULL DEFAULT FALSE,
    note TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT fk_student
        FOREIGN KEY(student_id) 
        REFERENCES students(id)
        ON DELETE CASCADE
);

CREATE TRIGGER tg_tutors_updated_at
BEFORE UPDATE ON tutors
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_tutors_student_id ON tutors(student_id);

-- ==========================================
-- TABELLA: attendances
-- ==========================================
CREATE TABLE attendances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL,
    date DATE NOT NULL,
    is_present BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'PRESENT', 'ABSENT')),
    canteen_used BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT fk_attendance_student
        FOREIGN KEY(student_id) 
        REFERENCES students(id)
        ON DELETE CASCADE,
    -- Un vincolo UNIQUE essenziale per evitare doppie presenze accidentali dello stesso studente nello stesso giorno
    CONSTRAINT uq_student_date UNIQUE (student_id, date)
);

CREATE TRIGGER tg_attendances_updated_at
BEFORE UPDATE ON attendances
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Indici per ottimizzare pesantemente le query statistiche (ad esempio per mese/giorno) e sulle assenze
CREATE INDEX idx_attendances_date ON attendances(date);
CREATE INDEX idx_attendances_student_date ON attendances(student_id, date);

-- ==========================================
-- TABELLA: student_monthly_plans
-- ==========================================
CREATE TABLE student_monthly_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL,
    year SMALLINT NOT NULL,
    month SMALLINT NOT NULL CHECK (month BETWEEN 1 AND 12),
    presenze_pagate INTEGER NOT NULL DEFAULT 0 CHECK (presenze_pagate >= 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT fk_student_monthly_plans_student
        FOREIGN KEY(student_id)
        REFERENCES students(id)
        ON DELETE CASCADE,
    CONSTRAINT uq_student_year_month UNIQUE (student_id, year, month)
);

CREATE TRIGGER tg_student_monthly_plans_updated_at
BEFORE UPDATE ON student_monthly_plans
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_student_monthly_plans_lookup ON student_monthly_plans(year, month);

-- ==========================================
-- TABELLA: teacher_shifts
-- ==========================================
CREATE TABLE IF NOT EXISTS teacher_shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    shift_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT chk_shift_time CHECK (start_time < end_time)
);

CREATE TRIGGER tg_teacher_shifts_updated_at
BEFORE UPDATE ON teacher_shifts
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_teacher_shifts_date ON teacher_shifts(shift_date);
CREATE INDEX IF NOT EXISTS idx_teacher_shifts_user_date ON teacher_shifts(user_id, shift_date);

-- ==========================================
-- TABELLA: closure_days
-- ==========================================
CREATE TABLE IF NOT EXISTS closure_days (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date DATE UNIQUE NOT NULL,
    title VARCHAR(150) NOT NULL,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_closure_days_updated_at
BEFORE UPDATE ON closure_days
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_closure_days_date ON closure_days(date);

-- ==========================================
-- TABELLA: afterschool_expenses
-- ==========================================
CREATE TABLE IF NOT EXISTS afterschool_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_date DATE NOT NULL,
    category VARCHAR(20) NOT NULL CHECK (category IN ('MENSA', 'ALTRO')),
    amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
    description TEXT DEFAULT '',
    receipt_reference VARCHAR(120),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_afterschool_expenses_updated_at
BEFORE UPDATE ON afterschool_expenses
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_afterschool_expenses_date ON afterschool_expenses(expense_date);
CREATE INDEX IF NOT EXISTS idx_afterschool_expenses_category ON afterschool_expenses(category);

-- ==========================================
-- TABELLE: afterschool_packages & afterschool_tariffs
-- ==========================================
CREATE TABLE IF NOT EXISTS afterschool_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    code VARCHAR(50) UNIQUE,
    monthly_days INTEGER NOT NULL DEFAULT 4,
    days_per_week INTEGER,
    is_active BOOLEAN NOT NULL DEFAULT true,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_afterschool_packages_updated_at
BEFORE UPDATE ON afterschool_packages
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS afterschool_tariffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES afterschool_packages(id) ON DELETE CASCADE,
    price NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    valid_from DATE NOT NULL,
    valid_to DATE NOT NULL DEFAULT '9999-01-01',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_afterschool_tariffs_updated_at
BEFORE UPDATE ON afterschool_tariffs
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_afterschool_tariffs_package ON afterschool_tariffs(package_id);
CREATE INDEX IF NOT EXISTS idx_afterschool_tariffs_dates ON afterschool_tariffs(valid_from, valid_to);

-- ==========================================
-- TABELLA: meal_tariffs
-- ==========================================
CREATE TABLE IF NOT EXISTS meal_tariffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    price NUMERIC(10,2) NOT NULL DEFAULT 5.50,
    valid_from DATE NOT NULL,
    valid_to DATE NOT NULL DEFAULT '9999-01-01',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_meal_tariffs_updated_at
BEFORE UPDATE ON meal_tariffs
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_meal_tariffs_dates ON meal_tariffs(valid_from, valid_to);

-- ==========================================
-- TABELLE: student_monthly_tariffs & student_monthly_settlements
-- ==========================================
CREATE TABLE IF NOT EXISTS student_monthly_tariffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    year SMALLINT NOT NULL,
    month SMALLINT NOT NULL,
    package_id UUID NOT NULL REFERENCES afterschool_packages(id) ON DELETE CASCADE,
    tariff_id UUID NOT NULL REFERENCES afterschool_tariffs(id) ON DELETE CASCADE,
    amount_paid NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    covered_days INTEGER NOT NULL DEFAULT 0,
    scheduled_weekdays SMALLINT[] NOT NULL DEFAULT '{}',
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    is_paid BOOLEAN NOT NULL DEFAULT false,
    paid_at DATE,
    assigned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_student_monthly_tariffs_updated_at
BEFORE UPDATE ON student_monthly_tariffs
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_student_monthly_tariffs_period ON student_monthly_tariffs(year, month);
CREATE INDEX IF NOT EXISTS idx_student_monthly_tariffs_student ON student_monthly_tariffs(student_id);
CREATE INDEX IF NOT EXISTS idx_student_monthly_tariffs_schedule ON student_monthly_tariffs(year, month, start_date);

CREATE TABLE IF NOT EXISTS student_monthly_settlements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    year SMALLINT NOT NULL,
    month SMALLINT NOT NULL,
    extra_days_count INTEGER NOT NULL DEFAULT 0,
    extra_days_unit_fee NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    extra_days_total NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    extra_paid BOOLEAN NOT NULL DEFAULT false,
    extra_paid_at TIMESTAMP WITH TIME ZONE,
    meals_count INTEGER NOT NULL DEFAULT 0,
    meal_unit_fee NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    meals_total NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    meals_paid BOOLEAN NOT NULL DEFAULT false,
    meals_paid_at TIMESTAMP WITH TIME ZONE,
    payment_method VARCHAR(50),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT uq_student_monthly_settlement UNIQUE(student_id, year, month)
);

CREATE TRIGGER tg_student_monthly_settlements_updated_at
BEFORE UPDATE ON student_monthly_settlements
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_student_monthly_settlements_period ON student_monthly_settlements(year, month);

-- ==========================================
-- TABELLE: projects, course_students, course_enrollments, course_installments
-- ==========================================
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(200) NOT NULL,
    type VARCHAR(50) DEFAULT 'CORSO',
    enrollment_fee NUMERIC(10, 2) DEFAULT 0.00,
    max_enrolled INTEGER DEFAULT 0,
    actual_enrolled INTEGER DEFAULT 0,
    start_date DATE,
    end_date DATE,
    description TEXT,
    location VARCHAR(200),
    is_manually_closed BOOLEAN NOT NULL DEFAULT false,
    closed_at DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS course_students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(100) NOT NULL,
    cognome VARCHAR(100) NOT NULL,
    email VARCHAR(150),
    telefono VARCHAR(50),
    data_nascita DATE,
    luogo_nascita VARCHAR(150),
    indirizzo_residenza VARCHAR(255),
    citta_residenza VARCHAR(120),
    possiede_tessera BOOLEAN NOT NULL DEFAULT FALSE,
    numero_tessera_arci VARCHAR(50) DEFAULT '',
    anno_tessera_arci VARCHAR(20) DEFAULT '',
    data_scadenza_tessera DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS course_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_student_id UUID NOT NULL REFERENCES course_students(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    total_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    installments_count SMALLINT NOT NULL DEFAULT 1,
    enrolled_at DATE NOT NULL DEFAULT CURRENT_DATE,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(course_student_id, project_id)
);

CREATE TABLE IF NOT EXISTS course_installments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    enrollment_id UUID NOT NULL REFERENCES course_enrollments(id) ON DELETE CASCADE,
    installment_number SMALLINT NOT NULL,
    amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    paid_at DATE,
    payment_method VARCHAR(50),
    receipt_reference VARCHAR(120),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(enrollment_id, installment_number)
);

-- ==========================================
-- TABELLE: afterschool_payments & afterschool_payment_allocations (016)
-- ==========================================
CREATE TABLE IF NOT EXISTS afterschool_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    payment_date DATE NOT NULL,
    payment_method VARCHAR(30) NOT NULL,
    receipt_reference VARCHAR(120),
    total_amount NUMERIC(10,2) NOT NULL CHECK (total_amount > 0),
    notes TEXT DEFAULT '',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_afterschool_payments_updated_at
BEFORE UPDATE ON afterschool_payments
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_afterschool_payments_date ON afterschool_payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_afterschool_payments_student ON afterschool_payments(student_id);

CREATE TABLE IF NOT EXISTS afterschool_payment_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES afterschool_payments(id) ON DELETE CASCADE,
    allocation_type VARCHAR(20) NOT NULL CHECK (allocation_type IN ('PACKAGE', 'EXTRA', 'MEALS')),
    tariff_id UUID REFERENCES student_monthly_tariffs(id) ON DELETE SET NULL,
    ref_year SMALLINT NOT NULL,
    ref_month SMALLINT NOT NULL,
    amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_afterschool_payment_alloc_payment ON afterschool_payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS idx_afterschool_payment_alloc_period ON afterschool_payment_allocations(ref_year, ref_month);

-- ==========================================
-- TABELLE: course_expenses & course_teacher_payments (016)
-- ==========================================
CREATE TABLE IF NOT EXISTS course_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    expense_date DATE NOT NULL,
    category VARCHAR(30) NOT NULL DEFAULT 'MATERIALI' CHECK (category IN ('MATERIALI', 'ALTRO')),
    amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
    description TEXT DEFAULT '',
    receipt_reference VARCHAR(120),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_course_expenses_updated_at
BEFORE UPDATE ON course_expenses
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_course_expenses_project ON course_expenses(project_id);
CREATE INDEX IF NOT EXISTS idx_course_expenses_date ON course_expenses(expense_date);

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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_course_teacher_payments_updated_at
BEFORE UPDATE ON course_teacher_payments
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_course_teacher_payments_project ON course_teacher_payments(project_id);
CREATE INDEX IF NOT EXISTS idx_course_teacher_payments_user ON course_teacher_payments(user_id);

-- ==========================================
-- TABELLE: student_pickup_delegates & student_consents (017)
-- ==========================================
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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TRIGGER tg_student_pickup_delegates_updated_at
BEFORE UPDATE ON student_pickup_delegates
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_student_pickup_delegates_student ON student_pickup_delegates(student_id);

CREATE TABLE IF NOT EXISTS student_consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    consent_type VARCHAR(30) NOT NULL CHECK (consent_type IN ('PHOTO_VIDEO', 'EXITS_TRANSPORT', 'PRIVACY')),
    is_signed BOOLEAN NOT NULL DEFAULT false,
    signed_date DATE,
    file_path VARCHAR(500),
    file_original_name VARCHAR(255),
    notes TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(student_id, consent_type)
);

CREATE TRIGGER tg_student_consents_updated_at
BEFORE UPDATE ON student_consents
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_student_consents_student ON student_consents(student_id);

-- ==========================================
-- TABELLA: audit_logs (018 / D19)
-- ==========================================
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

-- ==========================================
-- TABELLE: board_messages & board_message_reads (018 / D20)
-- ==========================================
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

CREATE TRIGGER tg_board_messages_updated_at
BEFORE UPDATE ON board_messages
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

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


