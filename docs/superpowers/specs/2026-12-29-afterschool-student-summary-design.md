# Design: Dashboard Riepilogo Studenti Doposcuola + Export PDF

**Data:** 2026-12-29  
**Stato:** Bozza in attesa di approvazione  
**Ambito:** Doposcuola (Backend Express/PostgreSQL + Frontend Angular)

---

## 1. Intento e obiettivo

Fornire ad **ADMIN** e **OFFICE** una pagina dedicata nella sezione **Doposcuola** per filtrare per **studente** e **mese/anno** e visualizzare in un unico colpo d'occhio:

- Le **numeriche di presenza e mensa** dello studente nel mese selezionato (presenze pagate, presenze assegnate non ancora saldate, presenze effettuate, extra, assenze, pasti consumati e pasti pagati).
- Gli **importi economici di dettaglio** (dovuto, già pagato, residuo per pacchetti, extra e pasti, più eventuali arretrati).
- Il **dettaglio giornaliero** delle presenze/assenze e dell'utilizzo mensa, insieme al riepilogo pacchetti/pagamenti del mese.
- La possibilità di **esportare un report PDF A4** pronto da inviare alle famiglie/tutor, con opzioni per includere/nascondere gli importi in Euro e aggiungere una nota libera per la famiglia.

---

## 2. Permessi, posizionamento e vincoli

- **Menu:** nuova voce **"Riepilogo Studenti"** nella sezione accordion **Doposcuola** (`primola_frontend/src/app/layout/main-layout.component.ts`).
- **Rotta frontend:** `/afterschool-student-summary`, protetta da `adminOrOfficeGuard`.
- **Autorizzazione backend:** `verifyToken` + `requireRole(['ADMIN', 'OFFICE'])`.
- **Non-goals:**
  - Non modifica i flussi di registrazione presenze o pagamenti esistenti.
  - Non include invio automatico email/WhatsApp (genera il PDF scaricabile pronto all'invio).
  - Non è accessibile ai docenti (`TEACHER`).
- **Compatibilità:** le query devono funzionare sia su PostgreSQL sia su `pg-mem` (ambiente di test in-memory).

---

## 3. Regole di calcolo delle metriche

Per uno studente `student_id` e un periodo `(year, month)`:

1. **Presenze pagate (`paid_covered_days`)**  
   Somma di `covered_days` dei pacchetti in `student_monthly_tariffs` con `is_paid = true` per `(student_id, year, month)`.
2. **Presenze assegnate non saldate (`unpaid_covered_days`)**  
   Somma di `covered_days` dei pacchetti assegnati con `is_paid = false` per `(student_id, year, month)`.
3. **Presenze totali coperte (`total_covered_days`)**  
   `paid_covered_days + unpaid_covered_days`.
4. **Presenze effettuate (`days_present`)**  
   Conteggio dei record `attendances` nel mese con `status = 'PRESENT'`.
5. **Presenze extra (`extra_days_count`)**  
   `Math.max(0, days_present - total_covered_days)`.
6. **Assenze (`days_absent`)**  
   Conteggio dei record `attendances` nel mese con `status = 'ABSENT'`.
7. **Pasti consumati (`meals_count`)**  
   Conteggio dei record `attendances` nel mese con `status = 'PRESENT' AND canteen_used = true`.
8. **Pasti pagati (`meals_paid_count` e stato `meals_paid`)**  
   Importo allocato `MEALS` per `(year, month)` confrontato con l'importo maturato dei pasti del mese (`meals_total`). Se `meals_residual <= 0` e `meals_count > 0`, tutti i pasti del mese risultano pagati (`meals_paid_count = meals_count`); altrimenti `meals_paid_count` riporta la stima dei pasti coperti dall'allocato (arrotondata per difetto sulla tariffa unitaria applicabile) accanto a `meals_allocated` e `meals_residual`.
9. **Importi economici:** riutilizzo di `paymentRepository.getMonthlyStudentBilling(year, month)` per coerenza totale con *Gestione Pagamenti Doposcuola* (pacchetti assegnati, `extra_days_total`, `extra_allocated`, `extra_residual`, `meals_total`, `meals_allocated`, `meals_residual`, `arrears`, `opening_balance`).

---

## 4. Approcci tecnici considerati

| Approccio | Descrizione | Trade-off | Scelta |
| :--- | :--- | :--- | :--- |
| **A. PDF server-side con `pdfkit`** | Endpoint dati JSON + endpoint `POST .../pdf` che genera il binario A4 con logo Primola lato server. | Richiede 1 nuova dipendenza leggera (`pdfkit`) nel backend; in cambio layout A4 identico su desktop e mobile, nome file pulito, pronto da allegare e riusabile in futuro. | **Scelto** |
| **B. Stampa browser (`@media print`)** | Stile CSS di stampa e `window.print()`. | Zero dipendenze, ma resa incoerente tra browser/OS e poco pratica da mobile. | Scartato |
| **C. PDF client-side (`jspdf`)** | Generazione PDF nel browser in Angular. | Appesantisce il bundle frontend e duplica logica se servirà invio server-side. | Scartato |

---

## 5. Architettura proposta

### Backend (`Primola_Backend`)
- **Dipendenza:** `pdfkit`.
- **Asset logo:** copia di `primola_frontend/src/assets/images/logo-primola-tight.png` in `Primola_Backend/src/assets/logo-primola-tight.png` (così il backend Docker è autonomo).
- **Nuovo modulo PDF:** `Primola_Backend/src/utils/studentSummaryPdf.js`
  - Funzione pura `buildStudentSummaryPdfBuffer(summary, options)` che restituisce un `Promise<Buffer>`.
  - Layout A4 pulito in italiano: intestazione con logo Primola + titolo + mese/anno + data di generazione, box anagrafica studente e tutore principale, griglia KPI presenze/pasti, tabella importi/pacchetti (solo se `include_amounts === true`), tabella giornaliera presenze/mensa/note, box finale *"Note per la famiglia"* (solo se valorizzato).
- **Controller (`reportController.js`):**
  - `getAfterschoolStudentSummary` (`GET /api/reports/afterschool-student-summary?student_id=...&year=YYYY&month=MM`)
  - `exportAfterschoolStudentSummaryPdf` (`POST /api/reports/afterschool-student-summary/pdf` con body `{ student_id, year, month, include_amounts, family_notes }`)
- **Routes (`src/routes/reports.js`):**
  - Entrambi protetti con `verifyToken, requireRole(['ADMIN', 'OFFICE'])`.

### Frontend (`primola_frontend`)
- **Modelli (`src/app/core/models/index.ts`):** interfacce `AfterschoolStudentSummary`, `AfterschoolStudentSummaryDay`, `AfterschoolStudentSummaryPayment`.
- **Servizio (`src/app/core/services/api.service.ts`):**
  - `getAfterschoolStudentSummary(studentId, year, month)`
  - `downloadAfterschoolStudentSummaryPdf(payload)` (request `responseType: 'blob'`).
- **Nuovo componente standalone:** `src/app/features/reports/afterschool-student-summary.component.ts`
  - Selettore studente (con ricerca o select ordinata per cognome) + selettore mese/anno con frecce `< / >`.
  - Stato vuoto chiaro finché non viene selezionato uno studente (o selezione automatica del primo studente disponibile).
  - Griglia card KPI: Presenze pagate, Assegnate non saldate, Presenze effettuate, Extra, Assenze, Pasti consumati / Pasti pagati.
  - Sezione riepilogo economico + pacchetti assegnati + pagamenti registrati nel mese (con eventuale avviso arretrati).
  - Tabella giornaliera (data, giorno della settimana, badge stato, pasto sì/no, note).
  - Pannello / barra di esportazione PDF con checkbox **"Includi importi in Euro"** (default: attiva), textarea opzionale **"Note per la famiglia"** e pulsante **"Esporta PDF"** con spinner di caricamento e download immediato.
- **Routing & Sidebar:**
  - `app.routes.ts`: rotta `afterschool-student-summary` con `adminOrOfficeGuard`.
  - `main-layout.component.ts`: voce di menu **"Riepilogo Studenti"** nel box **Doposcuola** e riconoscimento URL in `detectSectionFromUrl`.
