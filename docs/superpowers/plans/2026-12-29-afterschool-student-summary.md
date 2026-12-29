# Dashboard Riepilogo Studenti Doposcuola + Export PDF — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aggiungere nella sezione **Doposcuola** la pagina **"Riepilogo Studenti"** (`/afterschool-student-summary`) filtrabile per studente e mese/anno, con KPI di presenze pagate/effettuate/extra/pasti, importi economici di dettaglio, tabella giornaliera, e generazione server-side di un report **PDF A4** con `pdfkit` (con toggle per includere gli importi in Euro e campo opzionale note per la famiglia).

**Architecture:** Un nuovo endpoint backend `GET /api/reports/afterschool-student-summary` aggrega anagrafica studente/tutore, presenze giornaliere, pagamenti/allocazioni e dati di fatturazione riutilizzando `paymentRepository.getMonthlyStudentBilling(year, month)`. Un modulo dedicato `studentSummaryPdf.js` genera il PDF A4 con `pdfkit` (logo Primola incluso in `Primola_Backend/src/assets/`) esposto su `POST /api/reports/afterschool-student-summary/pdf`. Nel frontend Angular un componente standalone `AfterschoolStudentSummaryComponent` si collega alla sidebar Doposcuola, protetto da `adminOrOfficeGuard`.

**Tech Stack:** Node.js, Express, PostgreSQL / `pg-mem`, `pdfkit`, Jest/Supertest | Angular 22 standalone, Tailwind CSS, Signals, Vitest.

**Spec:** [docs/superpowers/specs/2026-12-29-afterschool-student-summary-design.md](../specs/2026-12-29-afterschool-student-summary-design.md)

## Global Constraints

- Accesso riservato esclusivamente a `ADMIN` e `OFFICE` (sia frontend con `adminOrOfficeGuard`, sia backend con `verifyToken, requireRole(['ADMIN', 'OFFICE'])`).
- `paid_covered_days` conteggia **solo** i giorni coperti da pacchetti assegnati con `is_paid = true`; i giorni di pacchetti con `is_paid = false` vanno separati in `unpaid_covered_days`.
- Tutte le query SQL devono funzionare su PostgreSQL e su `pg-mem`.
- L'export PDF deve supportare `include_amounts: boolean` e `family_notes?: string`.
- Unica nuova dipendenza consentita: `pdfkit` in `Primola_Backend/package.json`.

## Review Focus

- **Studente senza pacchetti né presenze nel mese:** la risposta JSON e il PDF devono rendere tutti i KPI a `0`, tabelle con stato vuoto leggibile e nessun crash/divisione per zero.
- **Pasti parzialmente pagati (`meals_allocated > 0 && meals_residual > 0`):** `meals_paid` è `false`, `meals_paid_count` è stimato per difetto in base alla tariffa pasto (mai superiore a `meals_count`) e gli importi allocati/residui restano esatti.
- **PDF con `include_amounts: false`:** nessuna cifra in Euro (`€`, `EUR`), né colonna importo, né totale dovuto/arretrati deve comparire nel PDF.
- **Note per la famiglia lunghe o assenti:** se vuote/solo spazi la sezione non compare nel PDF; se lunghe vanno a capo correttamente senza sovrapporre il footer.
- **Autorizzazione:** utenti con ruolo `TEACHER` o richieste senza token ricevono `403`/`401` su entrambi gli endpoint.

---

## File Structure

### Backend (`Primola_Backend`)
- Modify: `Primola_Backend/package.json` — aggiunta dipendenza `pdfkit`.
- Create: `Primola_Backend/src/assets/logo-primola-tight.png` — copia del logo da `primola_frontend/src/assets/images/logo-primola-tight.png`.
- Create: `Primola_Backend/src/utils/studentSummaryPdf.js` — generatore puro PDF A4 (`buildStudentSummaryPdfBuffer`).
- Modify: `Primola_Backend/src/controllers/reportController.js` — aggiunta `getAfterschoolStudentSummary` e `exportAfterschoolStudentSummaryPdf` (+ helper `buildAfterschoolStudentSummaryData`).
- Modify: `Primola_Backend/src/routes/reports.js` — registrazione route `GET /afterschool-student-summary` e `POST /afterschool-student-summary/pdf`.
- Create: `Primola_Backend/tests/unit/studentSummaryPdf.test.js` — test unitari generazione buffer PDF (con/senza importi, con/senza note, studente vuoto).
- Create: `Primola_Backend/tests/integration/afterschool_student_summary.test.js` — test integration endpoint JSON + PDF + RBAC + calcoli `is_paid=true/false` e pasti parziali.

### Frontend (`primola_frontend`)
- Modify: `primola_frontend/src/app/core/models/index.ts` — interfacce `AfterschoolStudentSummary`, `AfterschoolStudentSummaryDay`, `AfterschoolStudentSummaryPayment`.
- Modify: `primola_frontend/src/app/core/services/api.service.ts` — metodi `getAfterschoolStudentSummary` e `downloadAfterschoolStudentSummaryPdf`.
- Create: `primola_frontend/src/app/features/reports/afterschool-student-summary.component.ts` — dashboard completa filtrabile per studente/mese con pannello export PDF.
- Create: `primola_frontend/src/app/features/reports/afterschool-student-summary.component.spec.ts` — test Vitest del componente.
- Modify: `primola_frontend/src/app/app.routes.ts` — nuova rotta `afterschool-student-summary`.
- Modify: `primola_frontend/src/app/layout/main-layout.component.ts` — nuova voce di menu **"Riepilogo Studenti"** nel box **Doposcuola** e riconoscimento in `detectSectionFromUrl`.

---

### Task 1: Generatore PDF server-side (`pdfkit` + logo Primola)

**Files:**
- Modify: `Primola_Backend/package.json`
- Create: `Primola_Backend/src/assets/logo-primola-tight.png`
- Create: `Primola_Backend/src/utils/studentSummaryPdf.js`
- Test: `Primola_Backend/tests/unit/studentSummaryPdf.test.js`

**Interfaces:**
- Consumes: oggetto `summary` prodotto da Task 2 (struttura definita sotto) + `{ includeAmounts?: boolean, familyNotes?: string }`.
- Produces:
  - `buildStudentSummaryPdfBuffer(summary, options = {}) => Promise<Buffer>`
  - `buildStudentSummaryFilename(summary) => string` (formato `riepilogo-doposcuola-<cognome>-<nome>-<YYYY>-<MM>.pdf`, slug lowercase sicuro).

- [ ] **Step 1: Installare `pdfkit` e copiare il logo**
  - Eseguire in `Primola_Backend`: `npm install pdfkit`
  - Copiare `primola_frontend/src/assets/images/logo-primola-tight.png` in `Primola_Backend/src/assets/logo-primola-tight.png`.

- [ ] **Step 2: Scrivere il test unitario fallente `Primola_Backend/tests/unit/studentSummaryPdf.test.js`**
  - Testare:
    1. `buildStudentSummaryFilename` produce `riepilogo-doposcuola-rossi-mario-2026-12.pdf` anche con accenti/spazi.
    2. `buildStudentSummaryPdfBuffer(mockSummary, { includeAmounts: true, familyNotes: 'Grazie!' })` restituisce un `Buffer` non vuoto che inizia con `%PDF-`.
    3. `buildStudentSummaryPdfBuffer(emptySummary, { includeAmounts: false, familyNotes: '' })` restituisce un `Buffer` valido senza errori.
    4. Verifica testuale con stream/buffer (es. `compress: false` in test opzionale o verifica che `includeAmounts: false` ometta la sezione importi tramite helper esportato `buildPdfSectionsModel(summary, options)`): con `includeAmounts: false` la sezione `financials` è `null` e `familyNotes` vuota non produce il blocco note.

- [ ] **Step 3: Eseguire il test per verificare che fallisca**
  - Run: `cd Primola_Backend && npx jest tests/unit/studentSummaryPdf.test.js`
  - Expected: FAIL (`Cannot find module '../../src/utils/studentSummaryPdf'`).

- [ ] **Step 4: Implementare `Primola_Backend/src/utils/studentSummaryPdf.js`**
  - Esportare `buildStudentSummaryFilename`, `buildPdfSectionsModel`, `buildStudentSummaryPdfBuffer`.
  - Layout A4 (margine 40pt):
    1. Header con logo `src/assets/logo-primola-tight.png` (caricato solo se presente su disco), titolo *"Riepilogo Mensile Doposcuola"*, mese/anno in italiano e data generazione.
    2. Box anagrafica: studente (`nome cognome`, `scuola`), tutore principale (`nome cognome`, `telefono`, `email`).
    3. Griglia KPI (2 righe x 3 card o barra compatta): *Presenze pagate*, *Assegnate non saldate*, *Presenze effettuate*, *Presenze extra*, *Assenze*, *Pasti consumati / pagati*.
    4. Se `includeAmounts === true`: tabella riepilogo economico (pacchetti assegnati con stato Pagato/Da saldare, extra maturati/allocati/residui, pasti maturati/allocati/residui, arretrati e totale residuo).
    5. Tabella giornaliera (`data`, `giorno`, `stato`, `mensa`, `note`) con paginazione automatica se supera la pagina.
    6. Se `familyNotes` valorizzato (dopo `.trim()`): box *"Note per la famiglia"*.

- [ ] **Step 5: Eseguire il test unitario**
  - Run: `cd Primola_Backend && npx jest tests/unit/studentSummaryPdf.test.js`
  - Expected: PASS.

- [ ] **Step 6: Commit**
  - `git add Primola_Backend/package.json Primola_Backend/package-lock.json Primola_Backend/src/assets/logo-primola-tight.png Primola_Backend/src/utils/studentSummaryPdf.js Primola_Backend/tests/unit/studentSummaryPdf.test.js`
  - `git commit -m "feat(backend): add student monthly summary pdf generator"`

---

### Task 2: Endpoint Backend JSON e PDF (`/api/reports/afterschool-student-summary`)

**Files:**
- Modify: `Primola_Backend/src/controllers/reportController.js`
- Modify: `Primola_Backend/src/routes/reports.js`
- Test: `Primola_Backend/tests/integration/afterschool_student_summary.test.js`

**Interfaces:**
- Consumes:
  - `paymentRepository.getMonthlyStudentBilling(year, month)`
  - `buildStudentSummaryPdfBuffer(summary, options)` e `buildStudentSummaryFilename(summary)` da Task 1.
- Produces:
  - `GET /api/reports/afterschool-student-summary?student_id=<id>&year=YYYY&month=MM` → `200 { success: true, data: summary }`
  - `POST /api/reports/afterschool-student-summary/pdf` body `{ student_id, year, month, include_amounts = true, family_notes = '' }` → `200 application/pdf` con `Content-Disposition: attachment; filename="..."`
  - Struttura `summary`:
    - `period`: `{ year, month, from, to }`
    - `student`: `{ id, first_name, last_name, school, main_tutor: { full_name, phone, email } | null }`
    - `metrics`: `{ paid_covered_days, unpaid_covered_days, total_covered_days, days_present, extra_days_count, days_absent, meals_count, meals_paid_count, meals_paid }`
    - `financials`: `{ packages_total, packages_paid_total, packages_unpaid_total, extra_days_total, extra_allocated, extra_residual, extra_paid, meals_total, meals_allocated, meals_residual, arrears_total, opening_balance_total, total_due_month }`
    - `unit_rates`: `{ one_off_fee, meal_fee_student }`
    - `assigned_packages`: array da `billingRow.assigned_packages`
    - `payments`: array pagamenti del mese registrati in `afterschool_payments` per `(student_id, year, month)`
    - `daily_attendances`: array `{ date, status, is_present, canteen_used, notes }` ordinato per `date ASC`

- [ ] **Step 1: Scrivere i test di integration fallenti `Primola_Backend/tests/integration/afterschool_student_summary.test.js`**
  - Usare `supertest` su `app` con `pg-mem` (come negli altri test di `tests/integration/`).
  - Casi da verificare:
    1. Senza token → `401`; con ruolo `TEACHER` → `403`.
    2. Parametri mancanti o non validi (`student_id`, `year`, `month`) → `400`; studente inesistente → `404`.
    3. Studente con 1 pacchetto `is_paid = true` (4 gg) + 1 pacchetto `is_paid = false` (4 gg), 9 presenze, 1 assenza, 5 pasti consumati e pagamento parziale pasti → verifica esatta di `paid_covered_days = 4`, `unpaid_covered_days = 4`, `days_present = 9`, `extra_days_count = 1`, `days_absent = 1`, `meals_count = 5`, `meals_paid_count` coerente e `meals_paid = false`.
    4. Studente senza presenze né pacchetti → tutti i contatori `0`, `daily_attendances: []`, `payments: []`.
    5. `POST /api/reports/afterschool-student-summary/pdf` restituisce `200`, header `content-type: application/pdf`, `content-disposition` con `.pdf` e corpo che inizia con `%PDF-`.

- [ ] **Step 2: Eseguire i test per verificare che falliscano**
  - Run: `cd Primola_Backend && npx jest tests/integration/afterschool_student_summary.test.js`
  - Expected: FAIL (404 / route non ancora definita).

- [ ] **Step 3: Implementare `buildAfterschoolStudentSummaryData`, `getAfterschoolStudentSummary`, `exportAfterschoolStudentSummaryPdf` in `reportController.js` e registrare le route in `routes/reports.js`**
  - Riutilizzare `paymentRepo.getMonthlyStudentBilling(y, m)` per coerenza totale con *Gestione Pagamenti Doposcuola*.
  - Calcolare `paid_covered_days` sommando `covered_days` dei soli pacchetti con `pkg.is_paid === true`, e `unpaid_covered_days` degli altri.
  - Calcolare `meals_paid_count`: se `meals_count === 0` → `0`; se `meals_residual <= 0` → `meals_count`; altrimenti `Math.min(meals_count, Math.floor((meals_allocated + 1e-6) / unitMealPrice))` dove `unitMealPrice = meals_total / meals_count`.
  - Validare `family_notes` come stringa opzionale (trim, limite ragionevole es. 1500 caratteri).
  - Registrare entrambe le route in `Primola_Backend/src/routes/reports.js` con `verifyToken, requireRole(['ADMIN', 'OFFICE'])`.

- [ ] **Step 4: Eseguire i test di integration**
  - Run: `cd Primola_Backend && npx jest tests/integration/afterschool_student_summary.test.js`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add Primola_Backend/src/controllers/reportController.js Primola_Backend/src/routes/reports.js Primola_Backend/tests/integration/afterschool_student_summary.test.js`
  - `git commit -m "feat(backend): add afterschool student summary and pdf export endpoints"`

---

### Task 3: Modelli e metodi `ApiService` nel frontend

**Files:**
- Modify: `primola_frontend/src/app/core/models/index.ts`
- Modify: `primola_frontend/src/app/core/services/api.service.ts`

**Interfaces:**
- Produces:
  - Interfacce TypeScript: `AfterschoolStudentSummary`, `AfterschoolStudentSummaryDay`, `AfterschoolStudentSummaryPayment`, `AfterschoolStudentSummaryPdfRequest`.
  - Metodi `ApiService`:
    - `getAfterschoolStudentSummary(studentId: string | number, year: number, month: number): Observable<AfterschoolStudentSummary>`
    - `downloadAfterschoolStudentSummaryPdf(payload: AfterschoolStudentSummaryPdfRequest): Observable<Blob>`

- [ ] **Step 1: Aggiungere le interfacce in `primola_frontend/src/app/core/models/index.ts`**
  - Rispecchiare esattamente la struttura restituita da Task 2.

- [ ] **Step 2: Aggiungere i due metodi in `primola_frontend/src/app/core/services/api.service.ts`**
  - `getAfterschoolStudentSummary`: `GET /reports/afterschool-student-summary?student_id=...&year=...&month=...` con unwrap `res.data` coerente con gli altri metodi di `ApiService`.
  - `downloadAfterschoolStudentSummaryPdf`: `POST /reports/afterschool-student-summary/pdf` con `{ responseType: 'blob' }`.

- [ ] **Step 3: Verificare build/typecheck rapido**
  - Run: `cd primola_frontend && npm run build`
  - Expected: Build succeeds senza errori TypeScript.

- [ ] **Step 4: Commit**
  - `git add primola_frontend/src/app/core/models/index.ts primola_frontend/src/app/core/services/api.service.ts`
  - `git commit -m "feat(frontend): add api client and models for student summary report"`

---

### Task 4: Pagina `AfterschoolStudentSummaryComponent`, routing e voce di menu

**Files:**
- Create: `primola_frontend/src/app/features/reports/afterschool-student-summary.component.ts`
- Create: `primola_frontend/src/app/features/reports/afterschool-student-summary.component.spec.ts`
- Modify: `primola_frontend/src/app/app.routes.ts`
- Modify: `primola_frontend/src/app/layout/main-layout.component.ts`

**Interfaces:**
- Consumes: `ApiService.getStudents()`, `ApiService.getAfterschoolStudentSummary(...)`, `ApiService.downloadAfterschoolStudentSummaryPdf(...)`, `getSelectableYears()`, `AppDatePipe`.
- Produces: rotta `/afterschool-student-summary` protetta da `adminOrOfficeGuard`, voce **"Riepilogo Studenti"** nel box **Doposcuola** della sidebar.

- [ ] **Step 1: Scrivere i test del componente fallenti `afterschool-student-summary.component.spec.ts`**
  - Testare:
    1. All'init carica la lista studenti, seleziona il primo studente (ordinato per cognome) e carica il riepilogo del mese corrente.
    2. Cambio studente o mese/anno (o click freccia `<` / `>`) richiama `getAfterschoolStudentSummary` con i nuovi parametri.
    3. Mostra correttamente le metriche KPI (presenze pagate, non saldate, effettuate, extra, assenze, pasti consumati/pagati), gli importi economici e le righe giornaliere.
    4. Click su **"Esporta PDF"** invoca `downloadAfterschoolStudentSummaryPdf` passando `student_id`, `year`, `month`, `include_amounts` (valore checkbox) e `family_notes` (valore textarea).
    5. Stato vuoto quando uno studente non ha presenze né pacchetti nel mese.

- [ ] **Step 2: Eseguire i test Vitest per verificare che falliscano**
  - Run: `cd primola_frontend && npx vitest run src/app/features/reports/afterschool-student-summary.component.spec.ts`
  - Expected: FAIL (`Cannot find module './afterschool-student-summary.component'`).

- [ ] **Step 3: Implementare `AfterschoolStudentSummaryComponent`**
  - Stile coerente con `AfterschoolReportsComponent` e `PaymentsDashboardComponent` (card bianche `rounded-2xl border-slate-200/80`, palette slate/emerald/amber/blue/rose, layout mobile-friendly).
  - Barra filtri in alto: select studente (ordinato per cognome + filtro ricerca rapido) e selettore mese/anno con frecce `◀ / ▶`.
  - Banner di riepilogo anagrafico (scuola + tutore principale se presente) + eventuale alert arretrati se `financials.arrears_total > 0`.
  - Griglia KPI numerici: *Presenze pagate*, *Assegnate non saldate*, *Presenze effettuate*, *Presenze extra*, *Assenze*, *Pasti consumati / pagati*.
  - Box **Riepilogo economico & Pacchetti assegnati** + **Pagamenti registrati nel mese**.
  - Tabella giornaliera (data con `appDate`, giorno settimana, badge Presente/Assente, pasto sì/no, note).
  - Pannello **Esporta Report PDF**: checkbox **"Includi importi in Euro"** (default `true`), textarea **"Note per la famiglia (opzionale)"**, pulsante **"Esporta PDF"** con spinner durante il download via `URL.createObjectURL(blob)`.

- [ ] **Step 4: Collegare rotta in `app.routes.ts` e voce di menu in `main-layout.component.ts`**
  - `app.routes.ts`: `{ path: 'afterschool-student-summary', component: AfterschoolStudentSummaryComponent, canActivate: [adminOrOfficeGuard] }`.
  - `main-layout.component.ts`: aggiungere il link **"Riepilogo Studenti"** inside `@if (authService.canManageUsers())` nel box **Doposcuola** (subito prima o dopo *Rendicontazione Doposcuola*) e assicurarsi che `detectSectionFromUrl` restituisca `'doposcuola'` per `/afterschool-student-summary` (già coperto da `url.includes('/afterschool')`).

- [ ] **Step 5: Eseguire i test Vitest del nuovo componente e di `main-layout`**
  - Run: `cd primola_frontend && npx vitest run src/app/features/reports/afterschool-student-summary.component.spec.ts src/app/layout/main-layout.component.spec.ts`
  - Expected: PASS.

- [ ] **Step 6: Commit**
  - `git add primola_frontend/src/app/features/reports/afterschool-student-summary.component.ts primola_frontend/src/app/features/reports/afterschool-student-summary.component.spec.ts primola_frontend/src/app/app.routes.ts primola_frontend/src/app/layout/main-layout.component.ts`
  - `git commit -m "feat(frontend): add afterschool student summary dashboard and menu entry"`

---

### Task 5: Verifica end-to-end (suite test backend/frontend + build)

**Files:** nessuno nuovo (solo verifica).

- [ ] **Step 1: Eseguire suite backend**
  - Run: `cd Primola_Backend && npm test`
  - Expected: tutti i test passano senza regressioni.

- [ ] **Step 2: Eseguire suite test e build frontend**
  - Run: `cd primola_frontend && npm test && npm run build`
  - Expected: test verdi e build produzione completata senza errori.
