# Registro delle Decisioni Architetturali e Funzionali — Primola

> **Fonte Autorevole (Single Source of Truth)**: Questo documento raccoglie le decisioni architetturali, di dominio, RBAC e di flusso operativo concordate per il gestionale **Primola** (`Primola_Backend`, `primola_frontend`, Database PostgreSQL / `pg-mem`).
> In conformità a [`.gemini/rules.md`](.gemini/rules.md), ogni agente o sviluppatore deve consultare questo registro prima di modificare flussi o permessi e aggiornarlo contestualmente a qualsiasi nuova decisione progettuale.

---

## Indice Riepilogativo (D1–D21)

| ID | Titolo | Ambito Principale | Stato |
|---|---|---|---|
| **D1** | Appello Giornaliero & Pre-caricamento Attesi | Backend Attendances + Frontend `/dashboard` | Approvata (agg. D13) |
| **D2** | Fonte Unica Copertura Giorni Mensili | Pagamenti `/payments` + Report Mensile Admin | Approvata |
| **D3** | Unificazione Listino Tariffe Doposcuola | `afterschool_packages` + `system_settings` | Approvata |
| **D4** | Bilancio Economico Mensile — Previsto vs Incassato vs Pending | Report Finanziario `/admin/dashboard` | Approvata (agg. D13, D14) |
| **D5** | Chiusure Straordinarie & Festività Nazionali | Calendario, Appello, Reportistica | Approvata |
| **D6a** | Permessi `TEACHER` su Appello | RBAC Backend & Frontend `/dashboard` | Approvata (agg. D18) |
| **D6b** | Permessi `OFFICE` su Chiusure Straordinarie | RBAC Backend & Frontend `/afterschool-calendar` | Approvata |
| **D7** | Mensa Cumulativa a Consuntivo | Appello, Anagrafica, Calendario, Report | Approvata |
| **D8** | Menu Reportistica | Sidebar Navigation & Access Guards | Approvata |
| **D9** | Turni Doposcuola solo per gruppo `TEACHER` | Calendario Doposcuola & Assegnazioni | Approvata |
| **D10** | Backup Preventivo Automatico e Tutela Utenti | Database, Deploy & Script di Migrazione | Approvata |
| **D11** | Pianificazione Giorni Settimanali Mensili nei Pagamenti Doposcuola & Decorrenza da Data Pagamento | Pagamenti `/payments`, Anagrafica, Calendario, Appello, Report | Superata parz. da D13 |
| **D13** | Semplificazione Pagamenti (Solo Pacchetto), Copia Settimanale Calendario & Mobile Experience | Pagamenti `/payments`, Calendario `/afterschool-calendar`, Appello `/dashboard`, Report | Approvata (agg. D18) |
| **D14** | Contabilità Doposcuola per Cassa & Registro Incassi | Pagamenti `/payments`, `afterschool_payments`, Report Finanziario | Approvata |
| **D15** | Corsi: Stato Concluso, Spese, Pagamenti Docenti & Bilancio per Corso | `/projects`, `course_expenses`, `course_teacher_payments`, Report Admin | Approvata |
| **D16** | Tessera ARCI Fissa 30/09, Codici Interni & Anni Dinamici | Anagrafica Doposcuola & Corsi, Pacchetti, Selettori Anno | Approvata |
| **D17** | Anagrafica Minori, Deleghe al Ritiro & Consensi PDF | `students`, `student_pickup_delegates`, `student_consents` | Approvata |
| **D18** | Presenze a 3 Stati, Settimana Tipo & Vista Docente Ridotta | `attendances.status`, Calendario, Appello & Privacy Minori | Approvata |
| **D19** | Registro Audit Log & Tracciabilità Operazioni Critiche | `audit_logs`, Sicurezza & Governance | Approvata |
| **D20** | Bacheca Comunicazioni & Presa Visione | `board_messages`, `board_message_reads` | Approvata |
| **D21** | Sicurezza Utenti, Go-Live Fixes & Backup Cifrato | `users`, `afterschool_expenses`, `closure_days`, `scripts/` | Approvata |

---

## D1 — Appello Giornaliero & Pre-caricamento Attesi

### Decisione
1. L'endpoint `GET /api/attendances/expected?date=YYYY-MM-DD` e la pagina frontend `/dashboard` (**"Segna Presenze"**) caricano gli studenti attesi per la data selezionata direttamente dai record presenti nella tabella `attendances` per quella data (**aggiornato da D13**):
   - Gli studenti presenti in lista per la data `D` sono quelli già registrati in `attendances` (inseriti manualmente dall'appello/calendario o popolati tramite la copia settimanale *"Copia Alunni (Settimana Precedente)"* definita in **D13**), senza più pre-caricamento automatico da `student_monthly_tariffs` (`scheduled_weekdays` / `start_date`).
   - Nei giorni di chiusura straordinaria o festività nazionale italiana si applica la priorità definita in **D5** (nessuna copia automatica e pre-caricamento azzerato; restano visibili solo eventuali record già registrati manualmente in `attendances` per quella data).
2. Gli utenti `OFFICE` e `ADMIN` possono **rimuovere permanentemente** uno studente dall'appello di una specifica data tramite l'endpoint:
   - `DELETE /api/attendances/:date/:studentId` (protetto da `verifyToken`, `requireRole(['ADMIN', 'OFFICE'])`).
   - Lato frontend: `ApiService.deleteAttendance(date, studentId)` invocato da `AttendanceDashboardComponent.removeStudent(studentId)`.

### Riferimenti Tecnici
- Backend: `Primola_Backend/src/repositories/attendanceRepository.js`, `attendanceController.js`, `routes/attendances.js`.
- Frontend: `primola_frontend/src/app/core/services/api.service.ts`, `features/attendance/attendance-dashboard.component.ts`.

---

## D2 — Fonte Unica Copertura Giorni Mensili

### Decisione
1. Il sistema **Pacchetti & Pagamenti** (route `/payments`, API `/api/payments/*`, tabelle `student_monthly_tariffs` e `student_monthly_settlements`) costituisce l'**unica fonte di verità** per:
   - **Giorni coperti (`covered_days`)**: somma dei `covered_days` dei pacchetti assegnati allo studente nel mese/anno di riferimento in `student_monthly_tariffs`.
   - **Giorni extra (`extra_days`)**: calcolati automaticamente come `Math.max(0, days_present - covered_days)`.
2. È **rimossa** la modifica manuale di `presenze_pagate` (`student_monthly_plans`) dal Report Mensile Admin (`/admin/dashboard`, tab *Andamento Mensile*):
   - Il backend (`GET /api/reports/monthly`) legge i giorni coperti aggregando `COALESCE(SUM(covered_days), 0)` da `student_monthly_tariffs` per `(year, month)`.
   - La UI mostra il valore in sola lettura con etichetta **"Giorni Coperti (Pacchetti)"** e calcola l'eccedenza automaticamente con `Math.max(0, days_present - presenze_pagate)`.

### Riferimenti Tecnici
- Database: `student_monthly_tariffs`, `student_monthly_settlements`.
- Backend: `Primola_Backend/src/controllers/reportController.js` (`getMonthlyReport`), `repositories/paymentRepository.js`.
- Frontend: `primola_frontend/src/app/features/admin/admin-dashboard.component.ts`, `features/payments/payments-dashboard.component.ts`.

---

## D3 — Unificazione Listino Tariffe Doposcuola

### Decisione
1. La chiave `doposcuola_daily_fee` viene **rimossa** dalla UI e dalla logica di calcolo basata su `system_settings` (inclusa la rimozione del relativo input dal modal *"Tariffe Economiche Primola"* in `/admin/dashboard`).
2. Il listino unico ufficiale delle tariffe doposcuola è gestito esclusivamente tramite `afterschool_packages` e `afterschool_tariffs` (pagina `/admin/afterschool-packages`, API `/api/afterschool-packages`):
   - Pacchetti abbonamento settimanali: `1_DAY_WEEK`, `2_DAYS_WEEK`, `3_DAYS_WEEK`, `4_DAYS_WEEK`, `5_DAYS_WEEK`.
   - Tariffa singola / giorno extra: `ONE_OFF`.
   - Storico tariffe a validità temporale (`valid_from` .. `valid_to`).
3. In `system_settings` viene mantenuta la configurazione di **`meal_fee_student`** (€ / pasto addebitato allo studente). Il costo mensa fornitore è invece rilevato esclusivamente tramite le note spese reali (`afterschool_expenses` con `category = 'MENSA'`), senza tariffa fissa `meal_cost_provider`.

### Riferimenti Tecnici
- Database: `afterschool_packages`, `afterschool_tariffs`, `system_settings` (`meal_fee_student`).
- Backend: `Primola_Backend/src/controllers/reportController.js`, `repositories/afterschoolPackageRepository.js`.
- Frontend: `primola_frontend/src/app/features/admin/admin-dashboard.component.ts`, `features/admin/afterschool-packages-page.component.ts`.

---

## D4 — Bilancio Economico Mensile — Previsto vs Incassato vs Pending

> **Nota di Aggiornamento (D14)**: Il calcolo di `actual` (Incassato), `expected` (Maturato) e `pending` (Da Incassare) nel Report Finanziario Mensile passa al principio **per cassa** basato su `afterschool_payments` e `afterschool_payment_allocations`, separando i KPI mensili del Doposcuola dal bilancio cumulativo dei Corsi (rif. **D14** e **D15**).

### Decisione
Nel Report Finanziario Mensile (`GET /api/reports/financial-monthly?year=YYYY&month=MM`) e nella scheda *"Bilancio Economico"* di `/admin/dashboard` (oggetto `doposcuola.revenues`), le tre componenti economiche sono calcolate come segue (**aggiornato da D11 e D13**):

1. **`expected` (Maturato / Previsto)**:
   - Somma dei pacchetti assegnati agli studenti nel mese (`student_monthly_tariffs.amount_paid`); gli studenti privi di pacchetto assegnato nel mese contribuiscono con `0` alla quota pacchetti attesa. I giorni attesi nel mese (`expected_days`) sono calcolati dalla somma dei `covered_days` dei pacchetti assegnati allo studente nel mese (`assignedCoverageByStudent`, rif. **D13**), senza più dipendere da `scheduled_weekdays`/`start_date`.
   - `+` giorni extra maturati: `extra_days * ONE_OFF` (dove `extra_days = Math.max(0, days_present - covered_days)`).
   - `+` pasti consumati maturati: `actual_meals * meal_fee_student`.
2. **`actual` (Incassato)**:
   - Pacchetti pagati (`SUM(amount_paid)` da `student_monthly_tariffs`).
   - `+` giorni extra effettivamente saldati (`student_monthly_settlements.extra_paid = true`).
   - `+` pasti effettivamente saldati (`student_monthly_settlements.meals_paid = true`).
3. **`pending` (Da Incassare)**:
   - Giorni extra maturati non ancora saldati (`extra_paid = false`).
   - `+` pasti consumati non ancora saldati (`meals_paid = false`).

### Riferimenti Tecnici
- Backend: `Primola_Backend/src/controllers/reportController.js` (`getFinancialMonthlyReport`, includendo la corretta valorizzazione di `totalActualStudentDays` e `totalExpectedStudentDays` basato su `student_monthly_tariffs`).
- Frontend: `primola_frontend/src/app/core/models/index.ts` (`FinancialMonthlyReport`), `features/admin/admin-dashboard.component.ts`.

---

## D5 — Chiusure Straordinarie & Festività Nazionali

### Decisione
1. Sulle date registrate in `closure_days` e sulle **Festività Nazionali Italiane** — festività fisse (`01-01`, `01-06`, `04-25`, `05-01`, `06-02`, `08-15`, `11-01`, `12-08`, `12-25`, `12-26`) più Domenica di Pasqua e Lunedì dell'Angelo / Pasquetta (algoritmo di Butcher-Meeus):
   - Gli **studenti attesi automatici sono 0** sia in `/afterschool-calendar` (`GET /api/afterschool/week-summary`) che in `/dashboard` (`GET /api/attendances/expected`), **salvo** gli studenti aggiunti manualmente tramite record già presente in `attendances` per quella data.
   - Tali date sono **escluse** dal calcolo dei giorni/presenze attesi nei report giornalieri e mensili (`getDailyReport`, `getFinancialMonthlyReport`).
2. La logica di calcolo delle festività è condivisa in modo coerente tra frontend (`holidays.util.ts`) e backend (`src/utils/holidays.js` con `getItalianHoliday(dateStr)` e `isItalianHoliday(dateStr)`).

### Riferimenti Tecnici
- Backend: `Primola_Backend/src/utils/holidays.js`, `repositories/attendanceRepository.js`, `controllers/afterschoolController.js`, `controllers/reportController.js`.
- Frontend: `primola_frontend/src/app/core/utils/holidays.util.ts`, `features/afterschool/afterschool-calendar.component.ts`, `features/attendance/attendance-dashboard.component.ts`.

---

## D6 — Permessi Operativi RBAC (D6a & D6b)

### D6a — Permessi `TEACHER` su Appello
> **Nota di Aggiornamento (D18)**: A partire dalla v3.3, l'utente solo `TEACHER` può aggiornare sia `status` (`PLANNED`/`PRESENT`/`ABSENT`) sia **`canteen_used` (Pasto Sì/No)** sugli studenti già previsti nel giorno, ma **esclusivamente** nelle date in cui ha un turno assegnato in `teacher_shifts` (rif. **D18**).
- Gli utenti appartenenti esclusivamente al gruppo `TEACHER` (senza `ADMIN` né `OFFICE`) possono **unicamente** modificare lo stato di presenza `is_present` (**Presente / Assente**) sugli studenti già elencati nell'appello del giorno.
- Le operazioni su **`canteen_used` (Mensa)** e l'**aggiunta o rimozione** di studenti nella lista giornaliera sono strettamente riservate ai ruoli **`OFFICE` e `ADMIN`**.
- Lato backend: `attendanceController.bulkUpsert` filtra gli aggiornamenti ai soli studenti già attesi/registrati per la data e preserva il valore esistente di `canteen_used` quando il chiamante è solo `TEACHER`; `DELETE /api/attendances/:date/:studentId` richiede `requireRole(['ADMIN', 'OFFICE'])`.
- Lato frontend: `AuthService` controlla tali permessi tramite `canManageAttendanceStudents` e `canManageAttendanceMeals` (`isAdmin() || isOffice()`).

### D6b — Permessi `OFFICE` su Chiusure Straordinarie
- Sia **`ADMIN`** che **`OFFICE`** possono creare ed eliminare le giornate di chiusura straordinaria (`closure_days`).
- Backend: `POST /api/afterschool/closures` e `DELETE /api/afterschool/closures/:id` in `routes/afterschool.js` utilizzano `requireRole(['ADMIN', 'OFFICE'])` (gli utenti solo `TEACHER` ricevono `403 Forbidden`).
- Frontend: in `/afterschool-calendar`, il pulsante **"Chiusure"**, la modale di gestione chiusure e il pulsante di eliminazione chiusura utilizzano `canEdit()` (`isAdmin() || isOffice()`).

---

## D7 — Mensa Cumulativa a Consuntivo

### Decisione
1. I pasti **non** sono pre-pianificati né pre-attivati automaticamente dai campi `students.pasti_settimanali` o `students.giorni_mensa`.
2. Giornalmente, il personale `OFFICE` o `ADMIN` segna chi usufruisce della mensa (`canteen_used = true`, con valore predefinito sempre `false` sia negli attesi che nei nuovi inserimenti manuali).
3. I pasti vengono conteggiati **cumulativamente a consuntivo** a fine mese (`COUNT(CASE WHEN canteen_used = true THEN 1 END)`) per la rendicontazione mensa, il bilancio economico e il saldo in `/payments`.
4. Pulizia UI / Reportistica:
   - Rimozione della colonna/badge e dei campi **"Pasti Settimanali"** dall'Anagrafica Studenti (`/anagrafica` e `/anagrafica/:id/edit`), mantenendo i default `weekly_meals: 0` / `pasti_settimanali: 0` nei payload per compatibilità con i vincoli DB esistenti.
   - Rimozione di **"Pasti Previsti"** (`expectedMeals` / `expected_meals`) dai report (`/admin/dashboard` tab *Rendiconto Mensa*, `/afterschool-expenses`) e dalle viste/modali di `/afterschool-calendar` e `/dashboard`.

### Riferimenti Tecnici
- Backend: `attendanceRepository.js`, `afterschoolRepository.js`, `afterschoolController.js`, `reportController.js`.
- Frontend: `anagrafica.component.ts`, `student-edit.component.ts`, `attendance-dashboard.component.ts`, `afterschool-calendar.component.ts`, `admin-dashboard.component.ts`, `afterschool-expenses.component.ts`.

---

## D8 — Menu Reportistica

### Decisione
Vengono mantenute due viste di reportistica distinte per perimetro operativo ed economico, con aggiornamento delle voci nella sidebar (`MainLayoutComponent`):
1. **`/reports`** — accessibile a **`OFFICE` + `ADMIN`** (`reportsGuard`, API `/api/reports/operational-monthly`, `/api/reports/projects`, ecc.):
   - Rinominata nel menu laterale in **`"Rendicontazione Operativa"`**.
2. **`/admin/dashboard`** — accessibile **solo ad `ADMIN`** (`adminGuard`, API `/api/reports/financial-monthly` e riepiloghi avanzati):
   - Rinominata nel menu laterale in **`"Riepiloghi & Bilancio Admin"`**.

---

## D9 — Turni Doposcuola solo per gruppo `TEACHER`

### Decisione
Il menu a tendina per la selezione dell'insegnante nei turni doposcuola in `/afterschool-calendar` (`AfterschoolCalendarComponent.loadTeachers()`) deve elencare **esclusivamente** gli utenti appartenenti al gruppo **`TEACHER`**, in piena coerenza con il vincolo applicato dal backend sull'endpoint `/api/afterschool/assignments` (che accetta solo utenti con gruppo `TEACHER`).

---

## D10 — Backup Preventivo Automatico e Tutela Anagrafiche Utenti

### Decisione
1. **Backup Preventivo Obbligatorio**:
   - Qualsiasi operazione di migrazione SQL, seed, ripristino o manipolazione strutturale del database (sia in ambiente locale che su server remoto) **deve tassativamente generare un backup preventivo completo** del database attuale.
   - I backup sono salvati in formato dump SQL con timestamp univoco (`backups/primola_backup_YYYYMMDD_HHmmss.sql`).
   - Gli script di automazione (`scripts/deploy.ps1` e `scripts/deploy.sh`) sono strutturati per eseguire automaticamente `Backup-Db` / `backup_db` prima di procedere all'applicazione di qualsiasi file di migrazione SQL con `-Target migrate`. Se il backup fallisce, la migrazione viene interrotta immediatamente per prevenire perdite di dati.
2. **Tutela Inviolabile delle Anagrafiche Utenti**:
   - Gli utenti (`users`, `user_groups`, `groups`) costituiscono dati persistenti protetti e **non devono mai essere cancellati, sovrascritti o azzerati** durante operazioni di seed o pulizia dati.
   - Ogni script di rigenerazione o aggiornamento deve operare selettivamente solo sulle tabelle di dominio specifico (es. `students`, `tutors`, `attendances`), preservando la continuità di accesso e i ruoli RBAC di sistema.

### Riferimenti Tecnici
- Script: `scripts/deploy.ps1` (`Backup-Db`, `Run-Migration`), `scripts/deploy.sh` (`backup_db`, `run_migration`).
- Directory: `backups/`.
- Regole di Progetto: `.gemini/rules.md`.

---

## D11 — Pianificazione Giorni Settimanali Mensili nei Pagamenti Doposcuola & Decorrenza da Data Pagamento

> **Nota di Aggiornamento (D13)**: I punti **2, 3 e 4** di questa decisione (pianificazione `scheduled_weekdays`, `start_date`, pre-caricamento automatico da `student_monthly_tariffs` e alert di incongruenza calendario) sono **superati da D13**. Restano invece pienamente validi il punto **1** (rimozione `giorni_abbonamento` dall'Anagrafica) e il punto **5** (`previous_month_pending` e pulsante rapido *"Salda [Mese Precedente]"*).

### Decisione
1. **Spostamento dei Giorni di Frequenza dall'Anagrafica ai Pagamenti Mensili**:
   - I giorni di frequenza del doposcuola **non** sono più una proprietà statica dell'anagrafica dello studente, poiché possono variare di mese in mese e dipendono dall'effettiva sottoscrizione/pagamento del pacchetto mensile.
   - Dalla UI di Anagrafica (`/anagrafica` — form *"Nuovo Studente"* e tabella/card *"Lista Iscritti"* — e `/anagrafica/:id/edit`) vengono rimossi i selettori e i badge dei giorni di frequenza settimanale (`L M M G V`), inviando `giorni_abbonamento: []` (`{}`) come default per compatibilità con lo schema DB.
2. **Pianificazione Settimanale e Data di Decorrenza in `student_monthly_tariffs` (`/payments`)**:
   - La tabella `student_monthly_tariffs` include:
     - `scheduled_weekdays SMALLINT[] NOT NULL DEFAULT '{}'`: array dei giorni della settimana (`1 = Lunedì ... 5 = Venerdì`) concordati per il pacchetto nel mese.
     - `start_date DATE NOT NULL DEFAULT CURRENT_DATE`: data di pagamento/decorrenza da cui ha effetto la pianificazione nel mese selezionato.
   - Gli operatori `OFFICE` e `ADMIN` possono:
     - Assegnare un pacchetto (`POST /api/payments/assign-tariff`) specificando `scheduled_weekdays` e `start_date`.
     - Modificare in qualsiasi momento i giorni settimanali pianificati, la data di decorrenza e le note di un pacchetto già assegnato (`PUT /api/payments/tariffs/:assignmentId`) senza dover eliminare e ricreare il pagamento.
3. **Regola di Pre-caricamento Calendario e Appello (da `start_date` in poi)**:
   - Sia il Calendario Settimanale Doposcuola (`GET /api/afterschool/week-summary`, `afterschoolRepository.getStudentsForDate`) sia l'Appello Giornaliero (`GET /api/attendances/expected`, `attendanceRepository.getExpectedStudents`) e i Report (`getDailyReport`, `getFinancialMonthlyReport`) pre-caricano uno studente in una data `D` (non festiva e non presente in `closure_days`) **esclusivamente** se:
     - Esiste un record in `student_monthly_tariffs` per lo studente con `year = EXTRACT(YEAR FROM D)`, `month = EXTRACT(MONTH FROM D)`, **`D >= start_date`** e **`EXTRACT(ISODOW FROM D) = ANY(scheduled_weekdays)`**;
     - **oppure** esiste già una presenza registrata manualmente in `attendances` per quella data (`a.id IS NOT NULL`).
   - Le date del mese antecedenti a `start_date` **non** vengono popolate retroattivamente.
4. **Avviso Non Bloccante di Incongruenza Calendario (Festività / Chiusure / Decorrenza)**:
   - Nella modale di assegnazione/modifica pacchetto in `/payments`, il sistema calcola in tempo reale le date effettive del mese a partire da `start_date` che coincidono con `scheduled_weekdays`, escludendo le festività nazionali italiane (`getItalianHoliday`) e le chiusure straordinarie (`closure_days`).
   - Se il numero di date effettivamente pianificabili nel calendario differisce dai giorni coperti dal pacchetto (`covered_days` / `monthly_days`) o se il numero di giorni selezionati in `scheduled_weekdays` differisce da `days_per_week`:
     - Viene mostrato all'operatore un **alert informativo non bloccante (ambra)** che evidenzia la discrepanza (es. pagamento il `02/12/2026` di un pacchetto da `1 giorno/settimana` = 4 ingressi con scelta del **Martedì**: `01/12` escluso perché antecedente al pagamento, `08/12` escluso per *Immacolata Concezione*, con soli **3** martedì effettivi a calendario `15/12, 22/12, 29/12`).
     - La copertura contabile del pacchetto rimane invariata (`covered_days = 4`), consentendo allo studente di recuperare il giorno mancante in un'altra data del mese senza generare addebiti extra.
5. **Promemoria e Saldo Rapido Pendenze del Mese Precedente (`previous_month_pending`)**:
   - L'endpoint `GET /api/payments/monthly?year=YYYY&month=MM` calcola e restituisce per ogni studente l'oggetto `previous_month_pending` relativo al mese immediatamente precedente (`extra_days` e `meals` non ancora saldati).
   - Nella schermata `/payments` (sia nella riga dello studente che nella modale di assegnazione nuovo pacchetto), se `previous_month_pending.has_pending === true`, viene mostrato un badge di avviso con pulsante rapido **"Salda [Mese Precedente]"** per registrare immediatamente il saldo delle pendenze pregresse.

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/012_tariff_scheduled_weekdays_and_start_date.sql`, `010_student_monthly_tariffs_and_payments.sql`, `db_schema.sql`, `src/config/memoryDb.js`.
- Backend: `Primola_Backend/src/repositories/paymentRepository.js`, `attendanceRepository.js`, `afterschoolRepository.js`, `controllers/paymentController.js`, `controllers/reportController.js`, `routes/payments.js`.
- Frontend: `primola_frontend/src/app/core/models/payment.model.ts`, `core/services/api.service.ts`, `features/payments/payments-dashboard.component.ts`, `features/anagrafica/anagrafica.component.ts`, `features/anagrafica/student-edit.component.ts`.

---

## D13 — Semplificazione Pagamenti (Solo Pacchetto), Copia Settimanale Calendario & Mobile Experience

> **Nota di Aggiornamento (D18)**: Alla funzione *"Copia Alunni (Settimana Precedente)"* viene affiancato il popolamento da **Settimana Tipo** (`POST /api/afterschool/populate-typical-week` basato su `students.giorni_abbonamento`), e i record copiati/popolati utilizzano lo stato iniziale `status = 'PLANNED'` (rif. **D18**).

### Decisione
1. **Semplificazione Pagamenti (`/payments`, `student_monthly_tariffs`)**:
   - Vengono **rimossi** dalla UI di `/payments` e dai flussi di assegnazione/lettura (`POST /api/payments/assign-tariff`, `GET /api/payments/monthly`) i campi di previsione settimanale (`scheduled_weekdays`, `start_date`) e l'avviso non bloccante di incongruenza calendario.
   - L'assegnazione del pacchetto mensile torna alla **sola selezione del pacchetto (`package_id`) e note (`notes`)**, mantenendo la compatibilità con le colonne DB esistenti tramite i relativi valori di default.
   - Viene **mantenuto** integralmente il meccanismo di promemoria e saldo rapido delle pendenze del mese precedente (`previous_month_pending`, pulsante *"Salda [Mese Precedente]"*) introdotto in **D11**.
2. **Calendario & Appello guidati direttamente da `attendances` (`/afterschool-calendar`, `/dashboard`, Report)**:
   - Gli studenti attesi per una determinata data provengono **direttamente** dai record presenti nella tabella `attendances` per quella data (popolati manualmente oppure tramite la nuova funzionalità di copia settimanale).
   - Viene rimosso il filtro basato su `student_monthly_tariffs` (`scheduled_weekdays`, `start_date`) da `afterschoolRepository.getStudentsForDate`, `attendanceRepository.getExpectedStudents` e `reportController.getDailyReport`.
   - Nel Bilancio Economico Mensile (`reportController.getFinancialMonthlyReport`), i giorni attesi per studente (`expectedDaysByStudent`) vengono calcolati dalla somma dei `covered_days` dei pacchetti assegnati nel mese (`assignedCoverageByStudent`).
3. **Copia Settimanale Calendario (`ADMIN` e `OFFICE`)**:
   - Nella schermata `/afterschool-calendar`, vengono introdotte due nuove azioni CTA visibili **esclusivamente** ai ruoli **`OFFICE`** e **`ADMIN`** (nascoste per `TEACHER`, che riceve `403 Forbidden` lato API):
     - **"Copia Alunni (Settimana Precedente)"** (`POST /api/afterschool/copy-previous-students`): copia gli alunni presenti in `attendances` nei giorni Lunedì–Venerdì della settimana precedente (`-7 giorni`) nella settimana target, impostando sempre `is_present = false`, preservando `canteen_used` e impostando `notes = ''`.
     - **"Copia Docenti (Settimana Precedente)"** (`POST /api/afterschool/copy-previous-teachers`): copia i turni `teacher_shifts` dai giorni Lunedì–Venerdì della settimana precedente (`-7 giorni`) nella settimana target.
   - Entrambe le operazioni **saltano** automaticamente le date target che ricadono in Festività Nazionali Italiane (`isItalianHoliday`) o in Chiusure Straordinarie (`closure_days`) e **non sovrascrivono né duplicano** record già esistenti (`ON CONFLICT (student_id, date) DO NOTHING` per `attendances`; controllo su `(user_id, shift_date, start_time, end_time)` per `teacher_shifts`).
4. **Esperienza Mobile & Vista Giornaliera a Carosello (`< 768px`)**:
   - Su viewport mobile (`< 768px`), `/afterschool-calendar` presenta una vista giornaliera dedicata con **carosello continuo a scorrimento orizzontale (swipe left/right)** tra i giorni della settimana.
   - Le viste operative principali adottano card responsive ottimizzate per l'utilizzo su dispositivi mobili.

### Riferimenti Tecnici
- Backend: `Primola_Backend/src/controllers/paymentController.js`, `repositories/paymentRepository.js`, `repositories/afterschoolRepository.js`, `controllers/afterschoolController.js`, `routes/afterschool.js`, `repositories/attendanceRepository.js`, `controllers/reportController.js`.
- Frontend: `primola_frontend/src/app/features/payments/payments-dashboard.component.ts`, `features/afterschool/afterschool-calendar.component.ts`, `core/services/api.service.ts`, `core/models/payment.model.ts`.

---

## D14 — Contabilità Doposcuola per Cassa & Registro Incassi (agg. D4)

### Decisione
1. **Registro Movimenti di Cassa (`afterschool_payments` & `afterschool_payment_allocations`)**:
   - L'assegnazione di un pacchetto mensile (`student_monthly_tariffs`) registra il pattuito (`amount_paid`, `covered_days`) ma nasce con `is_paid = false`, `paid_at = NULL`.
   - Ogni incasso effettivo viene registrato tramite `POST /api/payments/collect` in `afterschool_payments` (`payment_date`, `payment_method` obbligatorio tra `CONTANTI | POS | BONIFICO`, `receipt_reference` opzionale, `total_amount`) e dettagliato per singole voci intere in `afterschool_payment_allocations` (`allocation_type`: `'PACKAGE' | 'EXTRA' | 'MEALS'`, `tariff_id`, `ref_year`, `ref_month`, `amount`).
   - Lo storno di un incasso (`DELETE /api/payments/movements/:paymentId`, ruoli `ADMIN`, `OFFICE`) elimina in transazione il movimento e le relative allocazioni, ripristinando `is_paid = false` / `paid_at = NULL` sui pacchetti collegati e risincronizzando `student_monthly_settlements`.
   - **Backfill storico (migrazione `016`)**: i record pre-esistenti in `student_monthly_tariffs` e `student_monthly_settlements` (`extra_paid = true` / `meals_paid = true`) vengono migrati con `payment_method = 'STORICO'` e `notes = 'Migrazione storico pre-v3.3'`.
2. **Saldo Inizio Mese & Arretrati Pregressi**:
   - Nella vista del mese `(Y, M)`, il saldo aperto (`opening_balance`) include i pacchetti non pagati del mese `M` più tutti gli arretrati pregressi aperti di mesi `< (Y, M)` (pacchetti `is_paid = false`, residui `EXTRA` e residui `MEALS` calcolati come `maturato - allocato`).
3. **Bilancio Mensile Doposcuola per Cassa (`GET /api/reports/financial-monthly`)**:
   - Le 4 KPI card superiori di `/admin/dashboard` espongono **esclusivamente il Doposcuola del mese selezionato (per cassa)**: *Entrate Incassate (Cassa)* (`SUM(afterschool_payments.total_amount)` per `payment_date` nel mese), *Uscite (Cassa)* (`afterschool_expenses` + turni `teacher_shifts` svolti con `shift_date <= oggi`), *Margine Netto Doposcuola*, *Pasti Confermati* (`status = 'PRESENT' AND canteen_used = true`).

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/016_payments_cash_and_course_accounting.sql`, `afterschool_payments`, `afterschool_payment_allocations`, `student_monthly_tariffs.(is_paid, paid_at)`.
- Backend: `paymentRepository.js`, `paymentController.js`, `reportController.js`.

---

## D15 — Corsi: Stato Concluso, Spese, Pagamenti Docenti & Bilancio per Corso

### Decisione
1. **Stato Corso Concluso**:
   - `projects` include `is_manually_closed BOOLEAN NOT NULL DEFAULT false` e `closed_at DATE`.
   - Regola unica: `is_concluded = (is_manually_closed === true) || (end_date !== null && end_date < todayStr)` (confronto stretto `< todayStr`).
   - Endpoint `PATCH /api/projects/:id/close` (`ADMIN`, `OFFICE`) per chiusura manuale o riapertura.
2. **Spese Corso & Pagamenti Docenti**:
   - `course_expenses` (`category`: `'MATERIALI' | 'ALTRO'`, `expense_date`, `amount`, `description`, `receipt_reference`).
   - `course_teacher_payments` (`user_id`, `payment_date`, `amount`, `payment_method` obbligatorio tra `CONTANTI | POS | BONIFICO`, `receipt_reference`, `notes`).
   - `course_installments` include `receipt_reference` e richiede metodo di pagamento obbligatorio (`CONTANTI`, `POS`, `BONIFICO`) sui nuovi incassi rata / "Salda Tutto".
3. **Bilancio per Singolo Corso**:
   - Esposto in `GET /api/projects/:id/balance` e `GET /api/reports/courses-balance` (`ADMIN` per il riepilogo economico consolidato; `OFFICE` può registrare spese e pagamenti docente nella scheda corso `/projects/:id`).
   - Quote incassate (`PAID`), rimanenze da incassare (`PENDING`), spese materiali/altro, compenso docente pattuito vs pagato effettivo, saldo finale corso (`quote_incassate - (spese + pagamenti_docenti)`).

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/016_payments_cash_and_course_accounting.sql`, `projects`, `course_expenses`, `course_teacher_payments`, `course_installments.receipt_reference`.

---

## D16 — Tessera ARCI Fissa 30/09, Codici Interni & Anni Dinamici

### Decisione
1. **Regola Tessera ARCI (`src/utils/arciCard.js` + `core/utils/arci-card.util.ts`)**:
   - Anno sociale dal **1° ottobre** al **30 settembre** successivo: se `mese(D) >= 10`, anno sociale `YYYY/(YYYY+1)` e scadenza `(YYYY+1)-09-30`; se `mese(D) <= 9`, anno sociale `(YYYY-1)/YYYY` e scadenza `YYYY-09-30`.
   - Dato `anno_tessera_arci` (`"2026/2027"` o `"2026"`), il backend calcola e impone sempre il `30/09` corrispondente, applicato sia a `students` sia a `course_students`.
2. **Codici Interni Pacchetti**: rimossi badge e input `code` dalla UI di gestione pacchetti (`AfterschoolPackagesTableComponent`); il backend genera/gestisce `code` internamente se omesso.
3. **Selettori Anno Dinamici**: utility condivisa `getSelectableYears(startYear = 2024, futureOffset = 2)` in tutti i componenti frontend con selettore anno.

---

## D17 — Anagrafica Minori, Deleghe al Ritiro & Consensi PDF

### Decisione
1. **Dati Minori & Contatto Emergenza (`students`, `student_pickup_delegates`, `student_consents`)**:
   - `students` estesa con tessera ARCI (`possiede_tessera`, `numero_tessera_arci`, `anno_tessera_arci`, `data_scadenza_tessera`) e contatto emergenza (`emergency_contact_name`, `emergency_contact_phone`, `emergency_contact_relation`).
   - La colonna `students.giorni_abbonamento` è riutilizzata come **Settimana tipo opzionale** (`1..5`), previo azzeramento storico (`UPDATE students SET giorni_abbonamento = '{}';` in migrazione `017`).
   - `student_pickup_delegates`: persone autorizzate al ritiro con numero documento obbligatorio (`documento_numero`).
   - `student_consents`: consensi (`'PHOTO_VIDEO' | 'EXITS_TRANSPORT' | 'PRIVACY'`) con stato firma, data e riferimento PDF su volume Docker (`UPLOADS_DIR/consents`, max `10 MB`, magic bytes `%PDF-`, streaming protetto da JWT).
2. **Validazione Tutore & Bonifica Anagrafiche**:
   - `POST /api/students` e `PUT /api/students/:id` richiedono almeno un tutore valido (rifiutati segnaposto storici `n/d`, `nn`, `nessun tutore`, `-`, telefoni `< 6` cifre).
   - `GET /api/students` espone `is_anagrafica_incompleta` per consentire la bonifica in `/anagrafica`; deleghe e consensi PDF hanno endpoint autonomi (`/api/students/:id/delegates`, `/api/students/:id/consents`).

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/017_student_minors_data_and_attendance_status.sql`.

---

## D19 — Registro Audit Log & Tracciabilità Operazioni Critiche

### Decisione
1. Viene introdotta la tabella `audit_logs` per tracciare in modo persistente e consultabile le operazioni critiche di sistema (gestione utenti, pagamenti/storni, spese, chiusure, modifiche anagrafiche rilevanti).
2. Ogni record registra attore (`actor_user_id`, `actor_name`, `actor_role`), entità (`entity_type`, `entity_id`), azione (`action`), sintesi leggibile (`summary`), dettagli strutturati (`details JSONB`) e timestamp (`created_at`).

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/018_golive_fixes_audit_and_board.sql`, `audit_logs`.

---

## D20 — Bacheca Comunicazioni & Presa Visione

### Decisione
1. Viene introdotta la bacheca interna `board_messages` per comunicazioni operative mirate per perimetro (`target_scope` tra `'ALL_STAFF'`, `'OFFICE_ONLY'`, `'SINGLE_USER'`, `'SHIFT_DATE'`) con ciclo di gestione (`workflow_status` tra `'INFO'`, `'DA_GESTIRE'`, `'RISOLTO'`, `resolved_by`, `resolved_at`).
2. La presa visione individuale è tracciata tramite `board_message_reads` (`PRIMARY KEY (message_id, user_id)`).

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/018_golive_fixes_audit_and_board.sql`, `board_messages`, `board_message_reads`.

---

## D21 — Sicurezza Utenti, Go-Live Fixes & Backup Cifrato

### Decisione
1. **Ciclo Password & Disabilitazione Utenti (`users`)**:
   - Aggiunti `password_reset_requested_at` e `must_change_password` (default `false`), ed esteso `status` per supportare `'DISABLED'` (`'PENDING'`, `'APPROVED'`, `'REJECTED'`, `'DISABLED'`) nel pieno rispetto della tutela **D10**.
2. **Allineamento Dati Pre-Go-Live (Migrazione `018`)**:
   - Aggiunto `receipt_reference` su `afterschool_expenses`.
   - Normalizzazione idempotente delle tessere ARCI (`possiede_tessera = true`) su `students` e `course_students` (`YYYY-09-30` e anno sociale coerente con D16).
   - Riallineamento dei movimenti backfill `'STORICO'` (`'Migrazione storico pre-v3.3'`) collegati ad allocazioni `PACKAGE` alla data `make_date(ref_year, ref_month, 1)`.
   - Precaricamento idempotente delle vacanze scolastiche 2026/2027 (`2026-12-23..2027-01-05` e `2027-03-25..2027-03-30`, esclusi weekend e festività nazionali) in `closure_days`.
3. **Backup Cifrato, Verifica Restore & Pulizia Demo**:
   - `scripts/backup_daily.sh`: `BACKUP_DIR=/srv/backup-app`, retention `14` giorni daily + `12` mesi monthly, cron alle `02:00`, verifica obbligatoria `REQUIRE_RCLONE_CRYPT=true` (solo remote `crypt`) con `rclone copy` (mai `sync`).
   - `scripts/verify_restore.sh`: verifica anche integrità/estrazione di `uploads_*.tar.gz` e i conteggi di `audit_logs` e `board_messages`.
   - `scripts/cleanup_demo_data.sh`: verifica un `ADMIN` reale `APPROVED` tramite `user_groups`/`groups`, rimuove `Rossi Mario` anche da `course_students`, ripulisce telefoni `'nn'`/`'N/D'` su `course_students`/`users` e segnala eventuali `tutors` con `'nn'`/`'N/D'`.

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/018_golive_fixes_audit_and_board.sql`, `db_schema.sql`, `init_full_db.sql`, `src/config/memoryDb.js`.
- Infra & Docs: `scripts/backup_daily.sh`, `scripts/verify_restore.sh`, `scripts/cleanup_demo_data.sh`, `docs/setup_docker_debian.md`.

---

## D18 — Presenze a 3 Stati, Settimana Tipo & Vista Docente Ridotta (agg. D6a, D13)

### Decisione
1. **Tre Stati su `attendances.status`**:
   - Colonna `status VARCHAR(20) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'PRESENT', 'ABSENT'))`.
   - Backfill in migrazione `017`: `is_present = true -> 'PRESENT'`, `is_present = false AND date < CURRENT_DATE -> 'ABSENT'`, `is_present = false AND date >= CURRENT_DATE -> 'PLANNED'`.
   - Invarianti: `is_present` sincronizzato a `(status === 'PRESENT')`; quando `status !== 'PRESENT'`, `canteen_used` forzato a `false`; report, mensa e giorni extra contano esclusivamente `status = 'PRESENT'`.
2. **Aggiornamento D6a — Vista Docente Ridotta & Privacy Minori**:
   - Un utente solo `TEACHER` può confermare sia `status` (`PLANNED`/`PRESENT`/`ABSENT`) sia `canteen_used` sugli studenti già previsti, ma **solo** nelle date in cui ha un turno assegnato in `teacher_shifts` (`has_shift: true`); senza turno `GET /api/attendances/expected` restituisce `{ has_shift: false, records: [] }` e `POST /api/attendances/bulk` risponde `403`.
   - La vista docente include allergeni, deleghe al ritiro, contatto emergenza, tutore principale e `package_alert_state` (`'OVER_PACKAGE'` se `covered_days_month > 0 && days_present_month > covered_days_month`; `'NO_PACKAGE'` nascosto ai `TEACHER`), senza alcun importo in Euro.
3. **Calendario Settimanale & Settimana Tipo**:
   - `GET /api/afterschool/week-summary` aggiunge `missing_teacher_warning` e `unconfirmed_count`.
   - `POST /api/afterschool/populate-typical-week` (`ADMIN`, `OFFICE`) popola i giorni Lun–Ven da `students.giorni_abbonamento` saltando festività e `closure_days`, con `status = 'PLANNED'`, `canteen_used = false`, restituendo `inserted_count` e `package_warnings[]`.

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/017_student_minors_data_and_attendance_status.sql`.

---

## D19 — Registro Audit Log & Tracciabilità Operazioni Critiche

### Decisione
1. Viene introdotta la tabella `audit_logs` per tracciare in modo persistente e consultabile le operazioni critiche di sistema (gestione utenti, pagamenti/storni, spese, chiusure, modifiche anagrafiche rilevanti).
2. Ogni record registra attore (`actor_user_id`, `actor_name`, `actor_role`), entità (`entity_type`, `entity_id`), azione (`action`), sintesi leggibile (`summary`), dettagli strutturati (`details JSONB`) e timestamp (`created_at`).

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/018_golive_fixes_audit_and_board.sql`, `audit_logs`.

---

## D20 — Bacheca Comunicazioni & Presa Visione

### Decisione
1. Viene introdotta la bacheca interna `board_messages` per comunicazioni operative mirate per perimetro (`target_scope` tra `'ALL_STAFF'`, `'OFFICE_ONLY'`, `'SINGLE_USER'`, `'SHIFT_DATE'`) con ciclo di gestione (`workflow_status` tra `'INFO'`, `'DA_GESTIRE'`, `'RISOLTO'`, `resolved_by`, `resolved_at`).
2. La presa visione individuale è tracciata tramite `board_message_reads` (`PRIMARY KEY (message_id, user_id)`).

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/018_golive_fixes_audit_and_board.sql`, `board_messages`, `board_message_reads`.

---

## D21 — Sicurezza Utenti, Go-Live Fixes & Backup Cifrato

### Decisione
1. **Ciclo Password & Disabilitazione Utenti (`users`)**:
   - Aggiunti `password_reset_requested_at` e `must_change_password` (default `false`), ed esteso `status` per supportare `'DISABLED'` (`'PENDING'`, `'APPROVED'`, `'REJECTED'`, `'DISABLED'`) nel pieno rispetto della tutela **D10**.
2. **Allineamento Dati Pre-Go-Live (Migrazione `018`)**:
   - Aggiunto `receipt_reference` su `afterschool_expenses`.
   - Normalizzazione idempotente delle tessere ARCI (`possiede_tessera = true`) su `students` e `course_students` (`YYYY-09-30` e anno sociale coerente con D16).
   - Riallineamento dei movimenti backfill `'STORICO'` (`'Migrazione storico pre-v3.3'`) collegati ad allocazioni `PACKAGE` alla data `make_date(ref_year, ref_month, 1)`.
   - Precaricamento idempotente delle vacanze scolastiche 2026/2027 (`2026-12-23..2027-01-05` e `2027-03-25..2027-03-30`, esclusi weekend e festività nazionali) in `closure_days`.
3. **Backup Cifrato, Verifica Restore & Pulizia Demo**:
   - `scripts/backup_daily.sh`: `BACKUP_DIR=/srv/backup-app`, retention `14` giorni daily + `12` mesi monthly, cron alle `02:00`, verifica obbligatoria `REQUIRE_RCLONE_CRYPT=true` (solo remote `crypt`) con `rclone copy` (mai `sync`).
   - `scripts/verify_restore.sh`: verifica anche integrità/estrazione di `uploads_*.tar.gz` e i conteggi di `audit_logs` e `board_messages`.
   - `scripts/cleanup_demo_data.sh`: verifica un `ADMIN` reale `APPROVED` tramite `user_groups`/`groups`, rimuove `Rossi Mario` anche da `course_students`, ripulisce telefoni `'nn'`/`'N/D'` su `course_students`/`users` e segnala eventuali `tutors` con `'nn'`/`'N/D'`.

### Riferimenti Tecnici
- Database: `Primola_Backend/db/migrations/018_golive_fixes_audit_and_board.sql`, `db_schema.sql`, `init_full_db.sql`, `src/config/memoryDb.js`.
- Infra & Docs: `scripts/backup_daily.sh`, `scripts/verify_restore.sh`, `scripts/cleanup_demo_data.sh`, `docs/setup_docker_debian.md`.

