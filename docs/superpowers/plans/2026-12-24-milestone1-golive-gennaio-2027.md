# Primola Milestone 1 (Go-Live Gennaio 2027) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Note: per `.gemini/rules.md` (Regola 8), if the user requests Swarm orchestration, map Tasks 1 & 10 to Phase 1 workers, Tasks 2–5 & 6–9 to Phase 2 workers (Hydrogen medium), and final verification to `verifier` (Flash medium). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver Primola Milestone 1 ready for the January 2027 reopening: cash-basis doposcuola accounting with unified opening-balance collection, per-course balance & manual closure, fixed 30/09 ARCI expiry, complete minor records with pickup delegates & PDF consents, 3-state attendances with shift-scoped `TEACHER` view and typical-week planning, plus ready-to-deploy infrastructure scripts (Tailscale HTTPS, server+Drive backup, restore test, safe demo cleanup).

**Architecture:** Incremental vertical extension on the existing Node.js/Express + PostgreSQL 16 (`pg-mem` for Jest) and Angular 22 Standalone + Tailwind CSS + Vitest stack. Introduces two additive migrations (`016` cash ledger & course accounting, `017` minor records & 3-state attendances), a dedicated `afterschool_payments` + `afterschool_payment_allocations` ledger for doposcuola cash flow, `multer`-backed authenticated PDF storage on a persistent Docker volume, and strict backend+frontend RBAC scoping `TEACHER` data to assigned `teacher_shifts` dates.

**Tech Stack:** Node.js, Express, `pg`, `pg-mem`, `multer`, Jest + Supertest, Angular 22 (Standalone, Signals), Tailwind CSS, Vitest, Docker Compose, Bash, Tailscale, `rclone`.

**Spec:** [`docs/superpowers/specs/2026-12-24-milestone1-golive-gennaio-2027-design.md`](../specs/2026-12-24-milestone1-golive-gennaio-2027-design.md)

## Global Constraints

- API response envelope MUST always be `{ success: boolean, data: any, error: string | null }`.
- All SQL queries MUST be parameterized; multi-table mutations MUST run inside `BEGIN`/`COMMIT`/`ROLLBACK`.
- `Primola_Backend/src/config/memoryDb.js` MUST stay 100% schema-compatible with PostgreSQL migrations `016` and `017` so `npm test` runs cleanly without an external DB.
- Rule **D10**: Migrations MUST NEVER delete or truncate `users`, `groups`, or `user_groups`; demo cleanup runs only via explicit `scripts/cleanup_demo_data.sh --execute` after mandatory backup.
- New cash payments MUST require `payment_date` (`YYYY-MM-DD`) and `payment_method IN ('CONTANTI', 'POS', 'BONIFICO')`; `receipt_reference` is optional (`VARCHAR(120)`). Historical migration backfill uses `payment_method = 'STORICO'`.
- ARCI card expiry MUST always resolve to `YYYY-09-30` (social year Oct 1 – Sep 30); no custom expiry date may be persisted.
- Attendance billing/reports MUST count ONLY `status = 'PRESENT'` (and meals ONLY when `status = 'PRESENT' AND canteen_used = true`); `status !== 'PRESENT'` MUST force `canteen_used = false`.
- `TEACHER` role MUST NOT see minor data (names, allergies, delegates, contacts) on dates without a `teacher_shifts` row, nor any Euro amounts or `/api/students` records.
- Do NOT SSH into or modify the remote server (`100.84.100.38`) during implementation.

## Review Focus

1. **Retroactive meal/attendance addition after settlement**: adding a meal to month `M-1` *after* `M-1` meals were collected must resurface the unpaid delta in month `M`'s `opening_balance` (pinned in Task 3).
2. **Spoofed PDF upload**: uploading a non-PDF file renamed with `.pdf` extension must fail magic-bytes (`%PDF-`) validation with HTTP `400` and remove any temp file from disk (pinned in Task 2).
3. **Off-shift `TEACHER` direct API access**: a `TEACHER` calling `GET /api/attendances/expected` or `POST /api/attendances/bulk` on a date with no `teacher_shifts` row must receive `{ has_shift: false, records: [] }` on GET and `403 Forbidden` on POST (pinned in Task 5).
4. **Course boundary date (`end_date === today`)**: a course whose `end_date` equals today must still report `is_concluded: false` unless `is_manually_closed = true` (pinned in Task 4).
5. **Unsafe demo cleanup without replacement `ADMIN`**: running `scripts/cleanup_demo_data.sh --execute` when `admin@primola.it` is the only active `ADMIN` must abort without deleting any user (pinned in Task 10).

---

## File Structure Overview

- **DB & Docs (Task 1)**: `Primola_Backend/db/migrations/016_payments_cash_and_course_accounting.sql`, `017_student_minors_data_and_attendance_status.sql`, `db_schema.sql`, `init_full_db.sql`, `src/config/memoryDb.js`, `decision.md`.
- **Backend Minori & ARCI (Task 2)**: `Primola_Backend/package.json`, `src/utils/arciCard.js`, `src/middlewares/uploadConsent.js`, `src/repositories/studentRepository.js`, `src/controllers/studentController.js`, `src/routes/students.js`, `src/repositories/courseStudentRepository.js`, `src/controllers/courseStudentController.js`.
- **Backend Cash Ledger & Payments (Task 3)**: `src/repositories/paymentRepository.js`, `src/controllers/paymentController.js`, `src/routes/payments.js`.
- **Backend Courses & Reports (Task 4)**: `src/repositories/projectRepository.js`, `src/controllers/projectController.js`, `src/routes/projects.js`, `src/repositories/courseEnrollmentRepository.js`, `src/controllers/courseEnrollmentController.js`, `src/controllers/reportController.js`, `src/routes/reports.js`.
- **Backend Attendances, Calendar & Teacher RBAC (Task 5)**: `src/repositories/attendanceRepository.js`, `src/controllers/attendanceController.js`, `src/repositories/afterschoolRepository.js`, `src/controllers/afterschoolController.js`, `src/routes/afterschool.js`.
- **Frontend Shared & Quick Fixes (Task 6)**: `core/utils/date.util.ts`, `core/utils/arci-card.util.ts`, `core/models/index.ts`, `core/models/payment.model.ts`, `core/services/api.service.ts`, `core/services/auth.service.ts`, `afterschool-packages-table.component.ts`, `course-students.component.ts`, plus dynamic `yearsList` across 6 components.
- **Frontend Anagrafica Minori (Task 7)**: `anagrafica.component.ts`, `student-edit.component.ts`.
- **Frontend Attendances & Calendar (Task 8)**: `attendance-dashboard.component.ts`, `afterschool-calendar.component.ts`, `main-layout.component.ts`.
- **Frontend Payments, Courses & Admin Dashboard (Task 9)**: `payments-dashboard.component.ts`, `projects-list.component.ts`, `project-detail.component.ts`, `course-payments.component.ts`, `admin-dashboard.component.ts`, `course-reports.component.ts`.
- **Infrastructure & Scripts (Task 10)**: `docker-compose.yml`, `scripts/setup_tailscale_https.sh`, `scripts/backup_daily.sh`, `scripts/verify_restore.sh`, `scripts/cleanup_demo_data.sh`, `docs/setup_docker_debian.md`.

---

### Task 1: Database Migrations (`016` & `017`), `memoryDb.js` Sync & `decision.md` (D14–D18)

**Files:**
- Create: `Primola_Backend/db/migrations/016_payments_cash_and_course_accounting.sql`
- Create: `Primola_Backend/db/migrations/017_student_minors_data_and_attendance_status.sql`
- Modify: `Primola_Backend/db/db_schema.sql`
- Modify: `Primola_Backend/db/init_full_db.sql`
- Modify: `Primola_Backend/src/config/memoryDb.js`
- Modify: `decision.md`
- Test: `Primola_Backend/tests/unit/migrationsSchema.test.js`

**Interfaces:**
- Consumes: Existing PostgreSQL tables (`students`, `tutors`, `attendances`, `student_monthly_tariffs`, `student_monthly_settlements`, `projects`, `course_students`, `course_installments`, `users`).
- Produces:
  - Tables: `afterschool_payments`, `afterschool_payment_allocations`, `course_expenses`, `course_teacher_payments`, `student_pickup_delegates`, `student_consents`.
  - Columns: `student_monthly_tariffs.(is_paid, paid_at)`, `course_installments.receipt_reference`, `projects.(is_manually_closed, closed_at)`, `students.(possiede_tessera, numero_tessera_arci, anno_tessera_arci, data_scadenza_tessera, emergency_contact_name, emergency_contact_phone, emergency_contact_relation)`, `course_students.(numero_tessera_arci, anno_tessera_arci)`, `attendances.status`.

- [ ] **Step 1: Write the failing schema test**

Create `Primola_Backend/tests/unit/migrationsSchema.test.js` asserting that `memoryDb` initializes cleanly and exposes all new tables (`afterschool_payments`, `afterschool_payment_allocations`, `course_expenses`, `course_teacher_payments`, `student_pickup_delegates`, `student_consents`) and columns (`attendances.status` defaulting to `'PLANNED'`, `student_monthly_tariffs.is_paid` defaulting to `false`, `projects.is_manually_closed` defaulting to `false`).

- [ ] **Step 2: Run test to verify it fails**

Run: `cd Primola_Backend && npx jest tests/unit/migrationsSchema.test.js`
Expected: FAIL (relations/columns do not exist in `memoryDb`).

- [ ] **Step 3: Create Migration `016_payments_cash_and_course_accounting.sql`**

Additive SQL migration:
- `ALTER TABLE student_monthly_tariffs ADD COLUMN IF NOT EXISTS is_paid BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS paid_at DATE;`
- `ALTER TABLE course_installments ADD COLUMN IF NOT EXISTS receipt_reference VARCHAR(120);`
- `ALTER TABLE projects ADD COLUMN IF NOT EXISTS is_manually_closed BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS closed_at DATE;`
- `CREATE TABLE IF NOT EXISTS afterschool_payments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE, payment_date DATE NOT NULL, payment_method VARCHAR(30) NOT NULL, receipt_reference VARCHAR(120), total_amount NUMERIC(10,2) NOT NULL CHECK (total_amount > 0), notes TEXT DEFAULT '', created_by UUID REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());`
- `CREATE TABLE IF NOT EXISTS afterschool_payment_allocations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), payment_id UUID NOT NULL REFERENCES afterschool_payments(id) ON DELETE CASCADE, allocation_type VARCHAR(20) NOT NULL CHECK (allocation_type IN ('PACKAGE', 'EXTRA', 'MEALS')), tariff_id UUID REFERENCES student_monthly_tariffs(id) ON DELETE SET NULL, ref_year SMALLINT NOT NULL, ref_month SMALLINT NOT NULL, amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0), created_at TIMESTAMPTZ DEFAULT NOW());`
- `CREATE TABLE IF NOT EXISTS course_expenses (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE, expense_date DATE NOT NULL, category VARCHAR(30) NOT NULL DEFAULT 'MATERIALI' CHECK (category IN ('MATERIALI', 'ALTRO')), amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0), description TEXT DEFAULT '', receipt_reference VARCHAR(120), created_by UUID REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());`
- `CREATE TABLE IF NOT EXISTS course_teacher_payments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT, payment_date DATE NOT NULL, amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0), payment_method VARCHAR(30) NOT NULL, receipt_reference VARCHAR(120), notes TEXT DEFAULT '', created_by UUID REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());`
- Idempotent historical backfill DO block: for pre-existing `student_monthly_tariffs` without a `PACKAGE` allocation, set `is_paid = true`, `paid_at = COALESCE(paid_at, assigned_at::date)` and insert matching `afterschool_payments` (`payment_method = 'STORICO'`, `notes = 'Migrazione storico pre-v3.3'`) + `afterschool_payment_allocations`; same for `student_monthly_settlements` where `extra_paid = true` or `meals_paid = true` (if no allocation exists yet for that `(student_id, year, month, type)`). Add indexes on `payment_date`, `student_id`, `project_id`, `(ref_year, ref_month)` and `set_updated_at` triggers.

- [ ] **Step 4: Create Migration `017_student_minors_data_and_attendance_status.sql`**

Additive SQL migration:
- `ALTER TABLE students ADD COLUMN IF NOT EXISTS possiede_tessera BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS numero_tessera_arci VARCHAR(50) DEFAULT '', ADD COLUMN IF NOT EXISTS anno_tessera_arci VARCHAR(20) DEFAULT '', ADD COLUMN IF NOT EXISTS data_scadenza_tessera DATE, ADD COLUMN IF NOT EXISTS emergency_contact_name VARCHAR(150) DEFAULT '', ADD COLUMN IF NOT EXISTS emergency_contact_phone VARCHAR(50) DEFAULT '', ADD COLUMN IF NOT EXISTS emergency_contact_relation VARCHAR(100) DEFAULT '';`
- Reset stale September 2026 schedule values: `UPDATE students SET giorni_abbonamento = '{}';`
- `ALTER TABLE course_students ADD COLUMN IF NOT EXISTS numero_tessera_arci VARCHAR(50) DEFAULT '', ADD COLUMN IF NOT EXISTS anno_tessera_arci VARCHAR(20) DEFAULT '';`
- `CREATE TABLE IF NOT EXISTS student_pickup_delegates (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE, nome VARCHAR(100) NOT NULL, cognome VARCHAR(100) NOT NULL, relazione VARCHAR(100) DEFAULT '', telefono VARCHAR(50) DEFAULT '', documento_tipo VARCHAR(50) DEFAULT '', documento_numero VARCHAR(80) NOT NULL, note TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());`
- `CREATE TABLE IF NOT EXISTS student_consents (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE, consent_type VARCHAR(30) NOT NULL CHECK (consent_type IN ('PHOTO_VIDEO', 'EXITS_TRANSPORT', 'PRIVACY')), is_signed BOOLEAN NOT NULL DEFAULT false, signed_date DATE, file_path VARCHAR(500), file_original_name VARCHAR(255), notes TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(), UNIQUE(student_id, consent_type));`
- `ALTER TABLE attendances ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'PRESENT', 'ABSENT'));`
- Backfill `attendances.status`: `UPDATE attendances SET status = CASE WHEN is_present = true THEN 'PRESENT' WHEN date < CURRENT_DATE THEN 'ABSENT' ELSE 'PLANNED' END;`

- [ ] **Step 5: Sync `db_schema.sql`, `init_full_db.sql`, `memoryDb.js`, and update `decision.md` (D14–D18)**

Mirror all new tables/columns in `db_schema.sql`, `init_full_db.sql`, and `src/config/memoryDb.js` (avoiding PostgreSQL syntax unsupported by `pg-mem`). Update `decision.md` index and add sections **D14**–**D18**, annotating updates on **D4**, **D6a**, and **D13**.

- [ ] **Step 6: Run tests and verify pass**

Run: `cd Primola_Backend && npx jest tests/unit/migrationsSchema.test.js`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add Primola_Backend/db/ Primola_Backend/src/config/memoryDb.js Primola_Backend/tests/unit/migrationsSchema.test.js decision.md
git commit -m "feat(db): add migrations 016 and 017, sync memoryDb and document D14-D18"
```

---

### Task 2: Backend — ARCI Card Utility (`30/09`), Tutor Validation, Pickup Delegates & Consent PDFs

**Files:**
- Modify: `Primola_Backend/package.json` (add `multer`)
- Create: `Primola_Backend/src/utils/arciCard.js`
- Create: `Primola_Backend/src/middlewares/uploadConsent.js`
- Modify: `Primola_Backend/src/repositories/studentRepository.js`
- Modify: `Primola_Backend/src/controllers/studentController.js`
- Modify: `Primola_Backend/src/routes/students.js`
- Modify: `Primola_Backend/src/repositories/courseStudentRepository.js`
- Modify: `Primola_Backend/src/controllers/courseStudentController.js`
- Test: `Primola_Backend/tests/unit/arciCard.test.js`
- Test: `Primola_Backend/tests/integration/students_minors.test.js`

**Interfaces:**
- Consumes: Task 1 tables (`students`, `tutors`, `student_pickup_delegates`, `student_consents`, `course_students`).
- Produces:
  - `arciCard.js`: `resolveArciCard({ possiede_tessera, anno_tessera_arci, referenceDate }) -> { possiede_tessera, anno_tessera_arci, data_scadenza_tessera, card_status, days_to_expiry }`
  - `studentController` / `routes/students.js`:
    - `GET /api/students` (includes `is_anagrafica_incompleta`, `possiede_tessera`, `data_scadenza_tessera`, `card_status`, `delegates_count`, `consents_summary`)
    - `GET /api/students/:id` (includes `pickup_delegates[]`, `consents[]`, `emergency_contact_*`, ARCI fields, `is_anagrafica_incompleta`)
    - `GET/POST /api/students/:id/delegates`, `PUT/DELETE /api/students/:id/delegates/:delegateId` (`ADMIN`, `OFFICE`)
    - `GET /api/students/:id/consents`, `POST /api/students/:id/consents/:type` (multipart PDF optional), `GET /api/students/:id/consents/:type/file`, `DELETE /api/students/:id/consents/:type/file` (`ADMIN`, `OFFICE`)

- [ ] **Step 1: Install `multer` and write failing unit & integration tests**

Run: `cd Primola_Backend && npm install multer`
Create `Primola_Backend/tests/unit/arciCard.test.js` testing:
- `2026-09-30` → social year `'2025/2026'`, expiry `'2026-09-30'`
- `2026-10-01` → social year `'2026/2027'`, expiry `'2027-09-30'`
- explicit `anno_tessera_arci: '2027/2028'` → expiry `'2028-09-30'`
- arbitrary user expiry date is ignored and overwritten with `YYYY-09-30`.

Create `Primola_Backend/tests/integration/students_minors.test.js` testing:
- `POST /api/students` rejects missing tutor or placeholder values (`first_name: 'Nessun tutore'`, `last_name: 'N/D'`, `phone: 'nn'`) with `400`.
- `GET /api/students` flags legacy student with placeholder tutor as `is_anagrafica_incompleta: true`.
- Autonomous `POST /api/students/:id/delegates` succeeds even on a student with incomplete legacy tutor.
- `POST /api/students/:id/consents/PRIVACY` accepts valid `%PDF-1.4` buffer and `GET .../file` streams `application/pdf` to `ADMIN`/`OFFICE`, returns `401`/`403` to `TEACHER`.
- **Review Focus #2**: uploading a text file renamed `fake.pdf` returns `400` and leaves no file on disk.
- `POST /api/course-students` forces `data_scadenza_tessera` to `YYYY-09-30` regardless of submitted date.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd Primola_Backend && npx jest tests/unit/arciCard.test.js tests/integration/students_minors.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement `src/utils/arciCard.js` and `src/middlewares/uploadConsent.js`**

- `arciCard.js`: implement `resolveArciCard` and `computeCardStatus` enforcing `YYYY-09-30` (Oct 1 renewal boundary).
- `uploadConsent.js`: `multer.diskStorage` to `process.env.UPLOADS_DIR || path.join(__dirname, '../../uploads/consents')`, UUID filename, `10 * 1024 * 1024` byte limit, `.pdf` + `application/pdf` filter, plus exported `verifyPdfMagicBytes(filePath)` helper that reads first 5 bytes (`%PDF-`) and `fs.unlinkSync`s invalid files before rejecting with `400`.

- [ ] **Step 4: Implement tutor validation, delegates & consents CRUD in `studentRepository.js`, `studentController.js`, `routes/students.js`, and ARCI lock in `courseStudentRepository.js` / `courseStudentController.js`**

- Shared helper `isValidTutor(t)` rejecting empty strings, `n/d`, `nn`, `nessun tutore`, `sconosciuto`, `madre ...`, `-`, or phones with `< 6` digits.
- Persist `emergency_contact_*`, ARCI fields (via `resolveArciCard`), `giorni_abbonamento` in `studentRepository`.
- Add autonomous repository/controller/route handlers for `/delegates` and `/consents` (with `fs.unlink` cleanup on file replacement/delete and safe `path.resolve` containment check).
- Apply `resolveArciCard` in `courseStudentRepository.create` and `update`.

- [ ] **Step 5: Run tests and verify pass**

Run: `cd Primola_Backend && npx jest tests/unit/arciCard.test.js tests/integration/students_minors.test.js tests/unit/studentController.test.js tests/integration/course_students_payments.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Primola_Backend/package.json Primola_Backend/package-lock.json Primola_Backend/src/ Primola_Backend/tests/
git commit -m "feat(backend): add ARCI 30/09 rule, tutor validation, pickup delegates and PDF consents"
```

---

### Task 3: Backend — Afterschool Cash Ledger (`afterschool_payments`), Unified Opening Balance & Arrears

**Files:**
- Modify: `Primola_Backend/src/repositories/paymentRepository.js`
- Modify: `Primola_Backend/src/controllers/paymentController.js`
- Modify: `Primola_Backend/src/routes/payments.js`
- Test: `Primola_Backend/tests/integration/payments.test.js`

**Interfaces:**
- Consumes: Task 1 tables (`afterschool_payments`, `afterschool_payment_allocations`, `student_monthly_tariffs`, `student_monthly_settlements`, `attendances.status`).
- Produces:
  - `GET /api/payments/monthly?year=Y&month=M` returning per student:
    - `tariffs[]` with `is_paid`, `paid_at`
    - `arrears`: `{ unpaid_packages[], periods: [{ year, month, extra_days, extra_residual, meals_count, meals_residual, total_residual }], total_arrears }`
    - `opening_balance`: `{ current_unpaid_packages_total, arrears_total, total_due }`
    - `movements[]` (recent `afterschool_payments` with allocations for that student)
    - `package_alert_state`: `'OK' | 'OVER_PACKAGE' | 'NO_PACKAGE'`
  - `POST /api/payments/collect` (`ADMIN`, `OFFICE`): `{ student_id, payment_date, payment_method, receipt_reference?, notes?, tariff_ids?: string[], extra_periods?: {year,month}[], meals_periods?: {year,month}[] }` -> `201` with created payment movement.
  - `DELETE /api/payments/movements/:paymentId` (`ADMIN`, `OFFICE`) -> `200` atomic storno.

- [ ] **Step 1: Write failing integration tests in `Primola_Backend/tests/integration/payments.test.js`**

Add test cases verifying:
- Assigning a package creates `is_paid: false` and increases `opening_balance.total_due` without creating a cash movement.
- `attendances` with `status = 'PLANNED'` do NOT generate extra days or meals; only `status = 'PRESENT'` does.
- `GET /api/payments/monthly` for January includes unpaid December package AND unpaid November meals in `arrears` and `opening_balance.total_due`.
- `POST /api/payments/collect` rejects missing `payment_date` or invalid `payment_method` with `400`; succeeds with `BONIFICO` + `receipt_reference: 'RIC-2027-001'`, settling selected whole items in 1 `afterschool_payments` row + N allocations.
- **Review Focus #1**: after settling October meals on Nov 4, adding a new `PRESENT` + `canteen_used = true` record in October causes the 1-meal residual (`mealFee`) to reappear in November's `opening_balance`.
- `DELETE /api/payments/movements/:paymentId` reverts `is_paid` to `false` on linked tariffs and restores residual balances.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd Primola_Backend && npx jest tests/integration/payments.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement cash ledger & arrears billing in `paymentRepository.js`, `paymentController.js`, `routes/payments.js`**

- Update `assignTariffToStudent` to insert `is_paid = false, paid_at = NULL`.
- Update `getMonthlyStudentBilling(year, month)` to query `attendances WHERE status = 'PRESENT'`, compute `arrears` across all prior `(y, m) < (year, month)` comparing accrued extra/meals against `SUM(afterschool_payment_allocations.amount)`, and compute `opening_balance` and `package_alert_state`.
- Implement `collectPayment` (atomic transaction validating `payment_method IN ('CONTANTI','POS','BONIFICO')`, computing exact whole-item amounts server-side so client cannot forge amounts, inserting `afterschool_payments` + `afterschool_payment_allocations`, updating `student_monthly_tariffs.is_paid` / `paid_at` and syncing `student_monthly_settlements`).
- Implement `deletePaymentMovement(paymentId)` (atomic storno) and wire routes `POST /collect` and `DELETE /movements/:paymentId`.

- [ ] **Step 4: Run tests and verify pass**

Run: `cd Primola_Backend && npx jest tests/integration/payments.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Primola_Backend/src/repositories/paymentRepository.js Primola_Backend/src/controllers/paymentController.js Primola_Backend/src/routes/payments.js Primola_Backend/tests/integration/payments.test.js
git commit -m "feat(payments): add cash ledger, unified opening balance, arrears and storno"
```

---

### Task 4: Backend — Course Concluded Logic, Course Expenses, Teacher Payments & Cash-Basis Reports

**Files:**
- Modify: `Primola_Backend/src/repositories/projectRepository.js`
- Modify: `Primola_Backend/src/controllers/projectController.js`
- Modify: `Primola_Backend/src/routes/projects.js`
- Modify: `Primola_Backend/src/repositories/courseEnrollmentRepository.js`
- Modify: `Primola_Backend/src/controllers/courseEnrollmentController.js`
- Modify: `Primola_Backend/src/controllers/reportController.js`
- Modify: `Primola_Backend/src/routes/reports.js`
- Test: `Primola_Backend/tests/integration/financial_operational_reports.test.js`
- Test: `Primola_Backend/tests/integration/users_projects.test.js`

**Interfaces:**
- Consumes: Task 1 (`projects.is_manually_closed`, `course_expenses`, `course_teacher_payments`, `afterschool_payments`, `course_installments.receipt_reference`), Task 3 (`afterschool_payments`).
- Produces:
  - `PATCH /api/projects/:id/close` (`ADMIN`, `OFFICE`): `{ is_manually_closed: boolean, closed_at?: string }`
  - `GET/POST /api/projects/:id/expenses`, `DELETE /api/projects/:id/expenses/:expenseId` (`ADMIN`, `OFFICE`)
  - `GET/POST /api/projects/:id/teacher-payments`, `DELETE /api/projects/:id/teacher-payments/:paymentId` (`ADMIN`, `OFFICE`)
  - `GET /api/projects/:id/balance` (`ADMIN`, `OFFICE` — financial margin/balance visible to `ADMIN`; expenses & teacher payments lists accessible to `OFFICE`)
  - `GET /api/reports/courses-balance?status=ALL|ACTIVE|CONCLUDED` (`ADMIN`)
  - `GET /api/reports/financial-monthly?year=Y&month=M` (`ADMIN`): `doposcuola.revenues.actual` from `afterschool_payments` filtered by `payment_date BETWEEN fromDate AND toDate`; `summary` strictly doposcuola monthly cash; `courses_balance[]` per-course summary.
  - `GET /api/reports/operational-monthly?year=Y&month=M` (`ADMIN`, `OFFICE`): courses concluded by `effective_end_date` with both `agreed_compensation` and `paid_compensation`.

- [ ] **Step 1: Write failing tests in `financial_operational_reports.test.js` and `users_projects.test.js`**

Assert:
- **Review Focus #4**: Course with `end_date === todayStr` (and `is_manually_closed = false`) has `is_concluded: false` and does NOT appear in concluded courses; after `PATCH /api/projects/:id/close` with `is_manually_closed: true`, `is_concluded` becomes `true`.
- Adding `course_expenses` (€45) and `course_teacher_payments` (€200) to a course with €400 paid installments yields `GET /api/projects/:id/balance` -> `paid_revenues: 400`, `total_expenses: 245`, `final_balance: 155`.
- `GET /api/reports/financial-monthly` counts a November package paid on `2026-11-05` + October meals paid on `2026-11-05` in November's `doposcuola.revenues.actual` (and NOT in October), while an unpaid November package contributes `0` to `actual` and appears in `pending`.
- `course_installments` pay endpoint persists `receipt_reference` and rejects invalid payment methods.
- `getDailyReport`, `getMensaReport`, `getMonthlyReport` count only `status = 'PRESENT'`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd Primola_Backend && npx jest tests/integration/financial_operational_reports.test.js tests/integration/users_projects.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement course accounting, manual closure & `receipt_reference` in `projectRepository/Controller/routes` and `courseEnrollmentRepository/Controller`**

- Compute `is_concluded = Boolean(p.is_manually_closed) || (Boolean(p.end_date) && p.end_date < todayStr)` consistently across `findAll` and `findById`.
- Add CRUD methods/endpoints for `close`, `expenses`, `teacher-payments`, and `balance`.
- Add `receipt_reference` and payment method validation (`CONTANTI`, `POS`, `BONIFICO`) in `courseEnrollmentRepository`/`Controller`.

- [ ] **Step 4: Update `reportController.js` and `routes/reports.js`**

- Rewrite `getFinancialMonthlyReport` doposcuola actuals to sum `afterschool_payments` + `afterschool_payment_allocations` by `payment_date BETWEEN fromDate AND toDate`; keep `summary` focused on Doposcuola monthly cash flow; add `GET /api/reports/courses-balance` (`getCoursesBalanceReport`).
- Update `getOperationalMonthlyReport` to filter concluded courses using `is_concluded` + `effective_end_date` and include `paid_compensation`.
- Update `getDailyReport`, `getMensaReport`, `getMonthlyReport` to filter on `status = 'PRESENT'`.

- [ ] **Step 5: Run tests and verify pass**

Run: `cd Primola_Backend && npx jest tests/integration/financial_operational_reports.test.js tests/integration/users_projects.test.js tests/unit/reportController.test.js tests/integration/course_students_payments.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Primola_Backend/src/ Primola_Backend/tests/
git commit -m "feat(courses,reports): add per-course balance, manual closure and cash-basis monthly reports"
```

---

### Task 5: Backend — 3-State Attendances, Shift-Scoped `TEACHER` View, Calendar Warnings & Typical Week

**Files:**
- Modify: `Primola_Backend/src/repositories/attendanceRepository.js`
- Modify: `Primola_Backend/src/controllers/attendanceController.js`
- Modify: `Primola_Backend/src/repositories/afterschoolRepository.js`
- Modify: `Primola_Backend/src/controllers/afterschoolController.js`
- Modify: `Primola_Backend/src/routes/afterschool.js`
- Test: `Primola_Backend/tests/unit/attendanceController.test.js`
- Test: `Primola_Backend/tests/integration/afterschool.test.js`

**Interfaces:**
- Consumes: Task 1 (`attendances.status`, `student_pickup_delegates`, `students.emergency_contact_*`, `students.giorni_abbonamento`).
- Produces:
  - `GET /api/attendances/expected?date=YYYY-MM-DD` -> `{ has_shift: boolean, records: AttendanceRow[] }` (each row has `status`, `is_present`, `canteen_used`, `allergeni_note`, `pickup_delegates[]`, `emergency_contact`, `main_tutor_name`, `main_tutor_phone`, `days_present_month`, `covered_days_month`, `package_alert_state` — note: for `TEACHER`, `NO_PACKAGE` is normalized to `'OK'` and zero Euro fields are returned).
  - `POST /api/attendances/bulk`: accepts `status` (`PLANNED|PRESENT|ABSENT`) + `canteen_used`; `TEACHER` requires shift on date (`403` otherwise) and can update both `status` and `canteen_used` on existing rows.
  - `GET /api/afterschool/week-summary?start_date=YYYY-MM-DD`: each day includes `missing_teacher_warning`, `unconfirmed_count`, `present_count`, `absent_count`; off-shift days for `TEACHER` omit minor details.
  - `POST /api/afterschool/copy-previous-students` -> returns `{ inserted_count, skipped_dates, package_warnings[] }`.
  - `POST /api/afterschool/populate-typical-week` (`ADMIN`, `OFFICE`) -> `{ week_start: YYYY-MM-DD }` -> `{ inserted_count, skipped_dates, package_warnings[] }`.

- [ ] **Step 1: Write failing tests in `attendanceController.test.js` and `afterschool.test.js`**

Assert:
- **Review Focus #3**: `TEACHER` with NO shift on `2027-01-12` gets `{ has_shift: false, records: [] }` from `GET /api/attendances/expected?date=2027-01-12` and `403` from `POST /api/attendances/bulk`.
- `TEACHER` WITH a shift on `2027-01-12` receives `allergeni_note`, `pickup_delegates`, `emergency_contact`, `OVER_PACKAGE` flag (and NOT `NO_PACKAGE`), and CAN update both `status: 'PRESENT'` and `canteen_used: true` via `POST /api/attendances/bulk`.
- Setting `status: 'ABSENT'` or `'PLANNED'` forces `is_present = false` and `canteen_used = false`.
- `GET /api/afterschool/week-summary` sets `missing_teacher_warning: true` on a day with students and 0 shifts, reports `unconfirmed_count`, and hides minor details on off-shift days for `TEACHER`.
- `POST /api/afterschool/copy-previous-students` and `POST /api/afterschool/populate-typical-week` skip Italian holidays & `closure_days`, insert with `status = 'PLANNED'`, `canteen_used = false`, and return `package_warnings` when a student exceeds `covered_days > 0`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd Primola_Backend && npx jest tests/unit/attendanceController.test.js tests/integration/afterschool.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement 3-state attendance & shift-scoped `TEACHER` logic in `attendanceRepository.js` and `attendanceController.js`**

- Add `hasTeacherShiftOnDate(userId, dateStr)` check.
- Enrich `getExpectedStudents(dateStr)` with `status`, `allergeni_note`, `emergency_contact_*`, `pickup_delegates`, `main_tutor_name/phone`, and monthly `days_present_month` / `covered_days_month` (`package_alert_state`).
- Enforce `status` / `is_present` / `canteen_used` invariants in `bulkUpsertAttendances` and allow `canteen_used` updates for on-shift `TEACHER` (D6a update).

- [ ] **Step 4: Implement calendar warnings, `populate-typical-week` & package overflow warnings in `afterschoolRepository.js`, `afterschoolController.js`, `routes/afterschool.js`**

- Update `week-summary`, `copyPreviousWeekStudents`, and add `populateTypicalWeekStudents` + `POST /api/afterschool/populate-typical-week`.

- [ ] **Step 5: Run full backend test suite to verify zero regressions**

Run: `cd Primola_Backend && npm test`
Expected: ALL backend Jest suites PASS.

- [ ] **Step 6: Commit**

```bash
git add Primola_Backend/src/ Primola_Backend/tests/
git commit -m "feat(attendances,afterschool): 3-state attendances, shift-scoped teacher RBAC and typical week"
```

---

### Task 6: Frontend — Shared Utils (Dynamic Years, ARCI `30/09`), Models, API/Auth Services & UI Quick Fixes

**Files:**
- Create: `primola_frontend/src/app/core/utils/date.util.ts`
- Create: `primola_frontend/src/app/core/utils/date.util.spec.ts`
- Create: `primola_frontend/src/app/core/utils/arci-card.util.ts`
- Create: `primola_frontend/src/app/core/utils/arci-card.util.spec.ts`
- Modify: `primola_frontend/src/app/core/models/index.ts`
- Modify: `primola_frontend/src/app/core/models/payment.model.ts`
- Modify: `primola_frontend/src/app/core/services/api.service.ts`
- Modify: `primola_frontend/src/app/core/services/auth.service.ts`
- Modify: `primola_frontend/src/app/features/admin/components/afterschool-packages-table.component.ts`
- Modify: `primola_frontend/src/app/features/course-students/course-students.component.ts`
- Modify: `primola_frontend/src/app/features/afterschool/afterschool-expenses.component.ts`, `reports/reports.component.ts`, `reports/afterschool-reports.component.ts`, `reports/course-reports.component.ts`, `payments/payments-dashboard.component.ts`, `admin/admin-dashboard.component.ts` (replace `[2024..2028]` with `getSelectableYears()`)

**Interfaces:**
- Consumes: Backend API contracts from Tasks 2–5.
- Produces:
  - `getSelectableYears(startYear = 2024, futureOffset = 2): number[]`
  - `getCurrentArciSocialYear(date?: Date): string`, `getArciExpiryDate(socialYear: string): string`, `getSelectableArciYears(): string[]`
  - Updated `ApiService` methods for Tasks 7–9 and `AuthService.canManageAttendanceMeals` returning `true` for `ADMIN | OFFICE | TEACHER`.

- [ ] **Step 1: Write failing unit tests for `date.util.ts`, `arci-card.util.ts`, and `afterschool-packages-table.component.spec.ts`**

Assert:
- `getSelectableYears()` dynamically includes `currentYear + 2` (never stops at fixed `2028` when year advances).
- `getCurrentArciSocialYear(new Date('2026-10-01')) === '2026/2027'` and `getArciExpiryDate('2026/2027') === '2027-09-30'`.
- `AfterschoolPackagesTableComponent` does NOT render `VOID_EXTRA`, `1_DAY_WEEK`, or `ONE_OFF` anywhere in its DOM.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd primola_frontend && npx vitest run src/app/core/utils/date.util.spec.ts src/app/core/utils/arci-card.util.spec.ts src/app/features/admin/components/afterschool-packages-table.component.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement utils, models, `ApiService`, `AuthService`, package codes removal, dynamic years & ARCI 30/09 lock on `course-students`**

- Create `date.util.ts` and `arci-card.util.ts`; replace all 6 hardcoded `[2024, 2025, 2026, 2027, 2028]` arrays.
- Remove `pkg.code` display badge and creation input from `afterschool-packages-table.component.ts`.
- In `course-students.component.ts`, replace manual expiry date input with social year selector + read-only `30/09/YYYY` display and optional `numero_tessera_arci`.
- Add all TypeScript models and `ApiService` endpoints needed by Tasks 7–9; update `AuthService.canManageAttendanceMeals`.

- [ ] **Step 4: Run tests and verify pass**

Run: `cd primola_frontend && npx vitest run src/app/core/ src/app/features/admin/components/afterschool-packages-table.component.spec.ts src/app/features/course-students/course-students.component.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add primola_frontend/src/app/
git commit -m "feat(frontend): add dynamic years, ARCI 30/09 util, hide package codes and update API models"
```

---

### Task 7: Frontend — Anagrafica Minori (Tutor Validation, Incomplete Filter, Delegates, Emergency, ARCI, Typical Week & PDF Consents)

**Files:**
- Modify: `primola_frontend/src/app/features/anagrafica/anagrafica.component.ts`
- Modify: `primola_frontend/src/app/features/anagrafica/anagrafica.component.spec.ts`
- Modify: `primola_frontend/src/app/features/anagrafica/student-edit.component.ts`
- Modify: `primola_frontend/src/app/features/anagrafica/student-edit.component.spec.ts`

**Interfaces:**
- Consumes: Task 2 backend endpoints & Task 6 `ApiService` methods (`getStudentDelegates`, `addStudentDelegate`, `deleteStudentDelegate`, `getStudentConsents`, `saveStudentConsent`, `downloadConsentPdf`, `deleteConsentPdf`) and `arci-card.util.ts`.
- Produces: Complete minor registration & edit UX with independent save flows for delegates & PDF consents.

- [ ] **Step 1: Write failing tests in `anagrafica.component.spec.ts` and `student-edit.component.spec.ts`**

Assert:
- Creating a student with placeholder tutor (`N/D` / `nn`) is blocked client-side with a clear validation message.
- `anagrafica.component` displays an *"Anagrafica incompleta"* badge and filters incomplete students when toggled.
- `student-edit.component` allows adding/removing pickup delegates and uploading/downloading PDF consents (`PHOTO_VIDEO`, `EXITS_TRANSPORT`, `PRIVACY`) independently of the main student form save, and locks ARCI expiry to `30/09`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd primola_frontend && npx vitest run src/app/features/anagrafica/`
Expected: FAIL.

- [ ] **Step 3: Implement minor fields, validation, incomplete filter, delegates & PDF consents UI**

- Update `anagrafica.component.ts` (creation form + list badges for allergies, ARCI status, and *"Anagrafica incompleta"* filter).
- Update `student-edit.component.ts` with dedicated cards:
  1. Dati anagrafici, allergie/intolleranze/diete in evidenza, secondo contatto emergenza, tessera ARCI (scadenza auto `30/09`), settimana tipo opzionale (Lun–Ven), tutori (validazione reale).
  2. Persone autorizzate al ritiro (deleghe con documento) con salvataggio autonomo.
  3. Consensi firmati (Foto/Video, Uscite/Trasporto, Privacy) con data firma, upload PDF (`accept="application/pdf"`), apertura autenticata via `Blob` URL e rimozione PDF.

- [ ] **Step 4: Run tests and verify pass**

Run: `cd primola_frontend && npx vitest run src/app/features/anagrafica/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add primola_frontend/src/app/features/anagrafica/
git commit -m "feat(anagrafica): add minor delegates, PDF consents, ARCI 30/09, emergency contact and tutor validation"
```

---

### Task 8: Frontend — 3-State Attendance Dashboard, Shift-Scoped Teacher UX & Enhanced Afterschool Calendar

**Files:**
- Modify: `primola_frontend/src/app/features/attendance/attendance-dashboard.component.ts`
- Modify: `primola_frontend/src/app/features/attendance/attendance-dashboard.component.spec.ts`
- Modify: `primola_frontend/src/app/features/afterschool/afterschool-calendar.component.ts`
- Modify: `primola_frontend/src/app/features/afterschool/afterschool-calendar.component.spec.ts`
- Modify: `primola_frontend/src/app/layout/main-layout.component.ts`
- Modify: `primola_frontend/src/app/layout/main-layout.component.spec.ts`

**Interfaces:**
- Consumes: Task 5 backend endpoints (`GET /api/attendances/expected`, `POST /api/attendances/bulk`, `GET /api/afterschool/week-summary`, `POST /api/afterschool/populate-typical-week`) & Task 6 `ApiService` / `AuthService`.
- Produces: Touch-friendly 3-state attendance UI, teacher safety drawer (allergies, delegates, emergency contacts), shift-empty banner, calendar warnings & typical-week population.

- [ ] **Step 1: Write failing tests in `attendance-dashboard.component.spec.ts`, `afterschool-calendar.component.spec.ts`, and `main-layout.component.spec.ts`**

Assert:
- `AttendanceDashboardComponent` renders 3 explicit states (`Previsto`, `Presente`, `Assente`), enables meal toggle for `TEACHER` when `status === 'PRESENT'`, resets `canteen_used = false` when switched to `ABSENT`/`PLANNED`, shows allergy highlight + pickup delegates/emergency drawer + `Extra X/Y` badge, and renders *"Nessun turno assegnato per questa data"* when `has_shift === false`.
- `AfterschoolCalendarComponent` shows *"Nessun docente in turno"* alert when `missing_teacher_warning === true`, shows *"X da confermare"* badge when `unconfirmed_count > 0`, and exposes *"Popola da Settimana Tipo"* CTA (for `ADMIN`/`OFFICE` only) displaying returned `package_warnings`.
- `MainLayoutComponent` hides Payments, Expenses, Anagrafica, and Admin Dashboard navigation items for `TEACHER`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd primola_frontend && npx vitest run src/app/features/attendance/ src/app/features/afterschool/afterschool-calendar.component.spec.ts src/app/layout/main-layout.component.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement 3-state attendance, teacher drawer, calendar warnings & sidebar audit**

- Update `attendance-dashboard.component.ts` (both mobile cards and desktop table) with 3-state selector, meal toggle for `TEACHER`, allergy banner, expandable *"Ritiro & Emergenze"* panel, `OVER_PACKAGE` badge, and `has_shift === false` state.
- Update `afterschool-calendar.component.ts` with missing-teacher alert, unconfirmed counter badge, *"Popola da Settimana Tipo"* button, and package overflow warnings banner.
- Audit and tighten `main-layout.component.ts` menu visibility for `TEACHER`.

- [ ] **Step 4: Run tests and verify pass**

Run: `cd primola_frontend && npx vitest run src/app/features/attendance/ src/app/features/afterschool/afterschool-calendar.component.spec.ts src/app/layout/main-layout.component.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add primola_frontend/src/app/features/attendance/ primola_frontend/src/app/features/afterschool/ primola_frontend/src/app/layout/
git commit -m "feat(attendance,calendar): 3-state attendance, teacher safety view, calendar alerts and typical week"
```

---

### Task 9: Frontend — Doposcuola Unified Collection, Course Balance & Cash-Basis Admin Dashboard

**Files:**
- Modify: `primola_frontend/src/app/features/payments/payments-dashboard.component.ts`
- Modify: `primola_frontend/src/app/features/payments/payments-dashboard.component.spec.ts`
- Modify: `primola_frontend/src/app/features/projects/projects-list.component.ts`
- Modify: `primola_frontend/src/app/features/projects/project-detail.component.ts`
- Modify: `primola_frontend/src/app/features/projects/project-detail.component.spec.ts`
- Modify: `primola_frontend/src/app/features/course-payments/course-payments.component.ts`
- Modify: `primola_frontend/src/app/features/course-payments/course-payments.component.spec.ts`
- Modify: `primola_frontend/src/app/features/admin/admin-dashboard.component.ts`
- Modify: `primola_frontend/src/app/features/admin/admin-dashboard.component.spec.ts`
- Modify: `primola_frontend/src/app/features/reports/course-reports.component.ts`

**Interfaces:**
- Consumes: Tasks 3 & 4 backend endpoints (`POST /api/payments/collect`, `DELETE /api/payments/movements/:id`, `PATCH /api/projects/:id/close`, `/expenses`, `/teacher-payments`, `/balance`, `GET /api/reports/courses-balance`, updated `financial-monthly` & `operational-monthly`).
- Produces: Complete cash-basis UI for Doposcuola & Per-Course Balance UI for Courses.

- [ ] **Step 1: Write failing tests for payments, project detail, course payments & admin dashboard**

Assert:
- `PaymentsDashboardComponent` displays *"Da incassare"* vs *"Incassato"* on packages, displays unified *"Saldo Inizio Mese"* (including multi-month arrears), requires `payment_date` + `payment_method` (`CONTANTI|POS|BONIFICO`) in the collection modal, sends `receipt_reference`, and allows toggling whole items for partial collection.
- `ProjectDetailComponent` renders concluded status correctly, allows manual close/reopen, adding/deleting course expenses and teacher payments, and displays the per-course balance summary.
- `CoursePaymentsComponent` requires payment method and sends `receipt_reference`.
- `AdminDashboardComponent` shows Doposcuola-only cash KPIs in the monthly header and renders a separate Per-Course Balance table filterable by `Tutti | In corso | Conclusi`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd primola_frontend && npx vitest run src/app/features/payments/ src/app/features/projects/ src/app/features/course-payments/ src/app/features/admin/admin-dashboard.component.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement unified collection UI, course balance UI & cash-basis admin dashboard**

- Update `payments-dashboard.component.ts` (remove *"Incassate all'assegnazione"* copy, add unified collection modal with whole-item checkboxes + arrears grouping + movement history with storno).
- Update `projects-list.component.ts` and `project-detail.component.ts` (status badge, manual close button, Expenses & Teacher Payments forms, Balance summary card).
- Update `course-payments.component.ts` (mandatory method + `receipt_reference`).
- Update `admin-dashboard.component.ts` (Doposcuola cash-basis KPIs + separate Per-Course Balance section) and `course-reports.component.ts` (agreed vs paid compensation).

- [ ] **Step 4: Run full frontend test suite and production build**

Run: `cd primola_frontend && npm test && npm run build`
Expected: ALL Vitest suites PASS and `ng build` exits with code `0`.

- [ ] **Step 5: Commit**

```bash
git add primola_frontend/src/app/
git commit -m "feat(payments,courses,admin): unified cash collection, per-course balance and cash-basis dashboard"
```

---

### Task 10: Infrastructure & Go-Live Scripts (Tailscale HTTPS, Backup + Drive + Restore Test, Safe Demo Cleanup)

**Files:**
- Modify: `docker-compose.yml`
- Create: `scripts/setup_tailscale_https.sh`
- Create: `scripts/backup_daily.sh`
- Create: `scripts/verify_restore.sh`
- Create: `scripts/cleanup_demo_data.sh`
- Modify: `docs/setup_docker_debian.md`

**Interfaces:**
- Consumes: Docker Compose service names (`primola_postgres`, `primola_backend`, `primola_frontend`), volume `primola_uploads`, DB tables from Task 1.
- Produces: Ready-to-run server scripts and updated Debian production runbook (not executed against remote host).

- [ ] **Step 1: Update `docker-compose.yml`**

- Bind `primola_frontend` port to `127.0.0.1:${PRIMOLA_WEB_PORT:-8082}:80`.
- Add named volume `primola_uploads` mounted at `/app/uploads` on `primola_backend` with `UPLOADS_DIR: /app/uploads`.

- [ ] **Step 2: Create `scripts/setup_tailscale_https.sh`**

Bash script (`set -euo pipefail`) checking `tailscale status`, binding `tailscale serve --bg http://127.0.0.1:${PRIMOLA_WEB_PORT:-8082}`, and printing the active `https://<node>.<tailnet>.ts.net` URL.

- [ ] **Step 3: Create `scripts/backup_daily.sh` and `scripts/verify_restore.sh`**

- `backup_daily.sh`: `pg_dump | gzip -9` + `docker run --rm -v primola_uploads:/data:ro ... tar czf` for PDF consents, local retention (30 daily + 12 monthly), optional `rclone copy` to `${RCLONE_REMOTE:-}` (Google Drive) with explicit error logging.
- `verify_restore.sh`: non-destructive restore of the latest (or argument-passed) `.sql.gz` into temporary DB `primola_restore_test` inside `primola_postgres`, querying row counts of `users`, `students`, `attendances`, `afterschool_payments`, `projects`, and dropping `primola_restore_test` in `trap EXIT`.

- [ ] **Step 4: Create `scripts/cleanup_demo_data.sh` (D10-compliant)**

- Defaults to `--dry-run`; requires `--execute` to apply changes.
- Calls `scripts/backup_daily.sh` (or `pg_dump` to `backups/`) before any write; aborts if backup fails.
- **Review Focus #5**: queries count of active `ADMIN` users excluding `admin@primola.it`; if `0`, aborts with non-zero exit code and prints instructions to create a real `ADMIN` first.
- Removes inside a single SQL transaction only the explicitly matched demo entities (`admin@primola.it`, `staff@primola.it`, student `Rossi Mario`, project `brcciali macrame` / `bracciali macrame`).

- [ ] **Step 5: Update `docs/setup_docker_debian.md` and run static verification**

Document Tailscale HTTPS setup, daily cron + `rclone` Google Drive configuration, `verify_restore.sh` test run, and `cleanup_demo_data.sh` go-live checklist.
Run:
```bash
chmod +x scripts/setup_tailscale_https.sh scripts/backup_daily.sh scripts/verify_restore.sh scripts/cleanup_demo_data.sh && bash -n scripts/setup_tailscale_https.sh scripts/backup_daily.sh scripts/verify_restore.sh scripts/cleanup_demo_data.sh
```
Expected: exit code `0` with zero syntax errors.

- [ ] **Step 6: Commit**

```bash
git add docker-compose.yml scripts/ docs/setup_docker_debian.md
git commit -m "chore(infra): bind localhost, add uploads volume, Tailscale HTTPS, backup/restore and demo cleanup scripts"
```

---

## Final End-to-End Verification Gate

After Task 10 completes, run all verification checks before declaring Milestone 1 ready:
1. `cd Primola_Backend && npm test` → 100% PASS
2. `cd primola_frontend && npm test && npm run build` → 100% PASS & clean production bundle
3. `bash -n scripts/*.sh` → exit code `0`
4. Verify no leftover `VOID_EXTRA` / `1_DAY_WEEK` / `ONE_OFF` rendering or hardcoded `[2024, 2025, 2026, 2027, 2028]` in `primola_frontend/src/app/`.
5. Confirm `git status` is clean and no remote deploy commands were run.
