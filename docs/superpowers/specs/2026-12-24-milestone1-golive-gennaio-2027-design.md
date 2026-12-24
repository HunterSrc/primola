# Design Spec — Primola Milestone 1 (Go-Live Gennaio 2027)

**Data**: 2026-12-24  
**Versione di partenza**: `3.2.0`  
**Ambito**: Revisione cliente v3.1.0 — Sezioni 1, 2, 3 + Sezione 6 (HTTPS Tailscale, backup + Drive + restore test, pulizia dati di prova, vista docente ridotta) + campo `riferimento_ricevuta` e metodo pagamento obbligatorio su tutti gli incassi.

---

## 1. Intento e Perché

Primola deve entrare in uso operativo reale alla **riapertura di gennaio 2027** per segreteria (`OFFICE`), amministrazione (`ADMIN`) ed educatori (`TEACHER`).  
Oggi l'applicazione ha una base completa ma presenta quattro blocchi che impediscono l'uso quotidiano in sicurezza:
1. **Contabilità non fedele alla cassa reale**: i pacchetti doposcuola risultano incassati al momento dell'assegnazione e il bilancio dei corsi spalma le uscite sul mese di chiusura (producendo margini mensili negativi privi di significato e marcando corsi futuri come già conclusi).
2. **Anagrafica minori incompleta rispetto alle linee guida**: mancano deleghe al ritiro con documento, secondo contatto di emergenza, allergie/diete in evidenza con accesso controllato, consensi firmati con PDF, tessera ARCI per i bambini del doposcuola e validazione dei tutori segnaposto (`N/D`, `nn`).
3. **Appello giornaliero ambiguo e permessi educatore disallineati**: un bambino *previsto* appare già *presente* (rischiando addebiti e pasti errati se l'educatore non tocca nulla), l'educatore non può confermare il pasto insieme alla presenza, e manca il filtro di privacy per turno assegnato.
4. **Esposizione infrastrutturale e dati demo**: l'app è servita in HTTP su porta `8082`, i backup non coprono ancora Drive/allegati né hanno verifica di ripristino, e sono ancora presenti dati/account di prova.

---

## 2. Obiettivi, Non-Obiettivi e Anti-Obiettivi

### Obiettivi (In Scope — Milestone 1)
- Gestire gli incassi doposcuola tramite un registro movimenti di cassa reale (`afterschool_payments`) con saldo unificato di inizio mese (pacchetto mese corrente + residui pasti/extra mese precedente), data effettiva, metodo obbligatorio e `riferimento_ricevuta` opzionale.
- Gestire il bilancio doposcuola mensile **per cassa** e il bilancio corsi **per singolo corso** (con spese materiali e pagamenti docenti), correggendo il criterio di corso concluso.
- Imporre la scadenza tessera ARCI fissa al `30/09` dell'anno sociale (rinnovo dal `1° ottobre`), rimuovere codici interni dalla UI pacchetti e rendere dinamici tutti i selettori anno.
- Completare la scheda minori con deleghe ritiro, secondo contatto emergenza, allergie in evidenza, consensi firmati con PDF archiviati su volume Docker protetto, tessera ARCI e validazione tutori obbligatori.
- Passare le presenze a **tre stati espliciti** (`PLANNED`, `PRESENT`, `ABSENT`), abilitare la spunta pasto anche al `TEACHER`, introdurre la settimana tipo opzionale con avvisi di superamento pacchetto, evidenziare giorni senza docente e giorni non confermati, e blindare la vista `TEACHER` ai soli giorni con turno assegnato in `teacher_shifts`.
- Predisporre nel repository tutti gli script e le configurazioni pronti per il go-live (Docker legato a `127.0.0.1`, Tailscale HTTPS, backup giornaliero DB + PDF + Google Drive, test di ripristino non distruttivo, pulizia sicura dati demo).

### Non-Obiettivi (Rinviati a Fase 2 / Post-Gennaio)
- Sezione 4: registro lezioni corsi, rinvii/recuperi lezioni, stato "in attivazione" (min/max iscritti), lezioni private come tipologia a sé, quota tessera 20 € separata dalla quota corso, unificazione fisica tra `students` e `course_students`.
- Sezione 5.3–5.4: export CSV/Excel Modello D, elenco solleciti con messaggio WhatsApp (ma il modello dati di Milestone 1 predispone già `receipt_reference`, `payment_method` e `afterschool_payments` per renderli immediati in Fase 2).
- Sezione 6.4 e 6.6: registro modifiche / audit log completo, recupero password e soft-delete utenti.
- Sezione 7: promemoria automatici, gruppi WhatsApp per corso, stampa PDF registri.
- Deploy effettivo o esecuzione di comandi sul server remoto `100.84.100.38` (verrà eseguito solo dopo approvazione separata dell'utente).

### Anti-Obiettivi (Cosa non deve MAI accadere)
- **Mai** contare come incassato un pacchetto assegnato senza movimento di cassa reale.
- **Mai** addebitare presenze, giorni extra o pasti per record in stato `PLANNED`.
- **Mai** esporre dati di minori (allergie, deleghe, contatti, nomi in appello) a un utente `TEACHER` in un giorno in cui non ha un turno registrato in `teacher_shifts`, né esporre importi economici o l'anagrafica completa `/api/students`.
- **Mai** mostrare all'educatore falsi allarmi *"Extra 1/0"* nei primi giorni del mese quando la segreteria non ha ancora assegnato il pacchetto mensile al bambino.
- **Mai** cancellare o sovrascrivere utenti reali durante migrazioni o script di pulizia (regola **D10**).

---

## 3. Vincoli di Progetto

- **Stack esistente**: Node.js + Express + `pg` (PostgreSQL 16 in produzione, `pg-mem` in `Primola_Backend/src/config/memoryDb.js` per i test Jest), Angular Standalone + Tailwind CSS + Vitest (`primola_frontend`), Docker Compose su Debian in rete privata Tailscale.
- **Contratti esistenti**: envelope JSON obbligatorio `{ success, data, error }`, JWT Bearer + RBAC (`ADMIN`, `OFFICE`, `TEACHER`), query SQL parametrizzate, transazioni atomiche.
- **Governance `decision.md`**: le nuove regole vanno documentate come **D14–D18**, aggiornando esplicitamente **D4** (bilancio per cassa), **D6a** (spunta pasto `TEACHER` e filtro per turno) e **D13** (settimana tipo affiancata a copia settimanale).
- **Tutela DB (D10)**: migrazioni puramente additive (con backfill non distruttivi) e backup preventivo obbligatorio prima di qualsiasi modifica sul DB di produzione.

---

## 4. Approcci Valutati e Scelta

| Approccio | Sintesi | Trade-off | Esito |
|---|---|---|---|
| **1. Estensione incrementale per domini verticali + ledger doposcuola** | 2 migrazioni additive (`016`, `017`), nuova tabella `afterschool_payments` + allocazioni, `course_expenses` + `course_teacher_payments`, `student_pickup_delegates` + `student_consents` (PDF su volume Docker via `multer`), `attendances.status`. | Basso rischio di regressione sui moduli v3.0–3.2 (`course_installments`, `afterschool_expenses`), pieno supporto `pg-mem`, pronto per viste unificate Modello D / ricevute in Fase 2. Richiede di mantenere allineato `memoryDb.js`. | **Scelto dall'utente** |
| **2. Libro mastro unico (`financial_transactions`) per tutta l'associazione** | Refactor di tutti i flussi economici (doposcuola, rate corsi, spese) in una sola tabella transazionale centrale. | Export Modello D immediato, ma refactoring invasivo su moduli già collaudati e alto rischio di regressioni prima di gennaio 2027. | Scartato |
| **3. Consegna in due rilasci separati** | Taglio A senza PDF consensi, settimana tipo e bilancio corsi; Taglio B in seguito. | Primo deploy più piccolo, ma lascia scoperti al giorno 1 requisiti richiesti dal cliente per la riapertura di gennaio. | Scartato |

---

## 5. Design Dettagliato

> **Legenda responsabilità**: dove non diversamente indicato, la decisione è stata confermata direttamente con l'utente. Le scelte marcate `[Scelta progettuale proposta]` sono dettagli definiti durante il design a supporto dei requisiti concordati.

### 5.1 Contabilità Doposcuola per Cassa & Registro Incassi (`D14`, agg. `D4`)

#### Modello Dati (Migrazione `016`)
1. **`student_monthly_tariffs`** (pacchetti mensili assegnati):
   - Rimane la tabella dei pacchetti assegnati per `(student_id, year, month)`, con importo atteso `amount_paid` (mantenuto il nome colonna per retrocompatibilità; rappresenta il prezzo pattuito del pacchetto) e `covered_days`.
   - Aggiunta colonna `is_paid BOOLEAN NOT NULL DEFAULT false` (stato derivabile/sincronizzato dalle allocazioni di cassa) e `paid_at DATE`.
   - **Backfill storico (decisione utente)**: i record già esistenti in `student_monthly_tariffs` prima della migrazione `016` vengono marcati `is_paid = true`, `paid_at = COALESCE(paid_at, assigned_at::date)` e viene generato per ciascuno un corrispondente movimento in `afterschool_payments` + allocazione di tipo `PACKAGE` (con `payment_method = 'CONTANTI'` o `'STORICO'`, `notes = 'Migrazione storico pre-v3.3'`), così il bilancio per cassa storico resta coerente e non perde i vecchi incassi. `[Scelta progettuale proposta: usare 'STORICO' come metodo nei soli record di backfill, mantenendo il vincolo applicativo CONTANTI/POS/BONIFICO sui nuovi incassi]`
2. **`afterschool_payments`** (nuovo registro movimenti di cassa — **scelta utente Opzione A**):
   - `id UUID PK`
   - `student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE`
   - `payment_date DATE NOT NULL` (data effettiva di incasso; determina il mese nel bilancio per cassa)
   - `payment_method VARCHAR(30) NOT NULL` (sui nuovi incassi obbligatoriamente `CONTANTI | POS | BONIFICO`)
   - `receipt_reference VARCHAR(120)` (opzionale; predisposizione collegamento webapp ricevute)
   - `total_amount NUMERIC(10,2) NOT NULL CHECK (total_amount > 0)`
   - `notes TEXT DEFAULT ''`
   - `created_by UUID REFERENCES users(id) ON DELETE SET NULL`
   - `created_at`, `updated_at`
3. **`afterschool_payment_allocations`** (dettaglio voci coperte dal singolo incasso):
   - `id UUID PK`
   - `payment_id UUID NOT NULL REFERENCES afterschool_payments(id) ON DELETE CASCADE`
   - `allocation_type VARCHAR(20) NOT NULL CHECK (allocation_type IN ('PACKAGE', 'EXTRA', 'MEALS'))`
   - `tariff_id UUID REFERENCES student_monthly_tariffs(id) ON DELETE SET NULL` (valorizzato quando `allocation_type = 'PACKAGE'`)
   - `ref_year SMALLINT NOT NULL`, `ref_month SMALLINT NOT NULL` (mese di competenza della voce: mese `M` per pacchetto, mese `M-1` o `M` per extra/pasti)
   - `amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0)`
   - `created_at`
   - **Backfill storico settlements**: per ogni record esistente in `student_monthly_settlements` con `extra_paid = true` o `meals_paid = true`, la migrazione genera il corrispondente movimento storico in `afterschool_payments` + allocazione `EXTRA`/`MEALS` con `payment_date = COALESCE(extra_paid_at::date, meals_paid_at::date, updated_at::date)` così il calcolo per residuo (`maturato - allocato`) è continuo anche sui mesi passati.

#### Calcolo Saldo Inizio Mese, Arretrati & Pagamenti Parziali (Decisioni utente)
Per uno studente nella vista del mese `(Y, M)`:
- **Pacchetti del mese `M` da incassare**: tutti i record in `student_monthly_tariffs` per `(Y, M)` con `is_paid = false`.
- **Arretrati pregressi aperti (tutti i mesi `< (Y, M)`)**:
  - Eventuali pacchetti di mesi precedenti ancora con `is_paid = false` (elencati con mese di competenza).
  - Per ogni mese precedente `< (Y, M)` con saldo residuo `> 0`:
    - **Residuo extra**: `Math.max(0, (Math.max(0, days_present - covered_days) * one_off_fee) - SUM(allocations EXTRA per quel mese))` (contando **solo** `attendances.status = 'PRESENT'`).
    - **Residuo pasti**: `Math.max(0, SUM(pasti con status = 'PRESENT' AND canteen_used = true prezzati per data) - SUM(allocations MEALS per quel mese))`.
  - In questo modo **nessun debito sparisce** al cambio mese (es. un pacchetto di dicembre non pagato o pasti di novembre ancora aperti restano visibili nel saldo di gennaio, raggruppati per mese di competenza) e una correzione retroattiva di un pasto riemerge automaticamente come residuo.
- **Saldo di inizio mese (`opening_balance`)**: somma di *pacchetti mese M non pagati* + *tutti gli arretrati pregressi aperti* (pacchetti non pagati, residui extra e residui pasti di mesi `< (Y, M)`).
- **Pagamento parziale per singole voci intere (decisione utente)**: nella modale *"Registra Incasso"* (`POST /api/payments/collect`) l'operatore può incassare tutto il saldo di inizio mese con un solo click oppure selezionare solo un sottoinsieme di **voci intere** (es. oggi incassa il pacchetto di novembre `120 €` e domani i pasti di ottobre `33 €`); non sono previsti acconti liberi parziali in Euro sulla stessa voce.
  - Il payload accetta `student_id`, `payment_date` (obbligatoria), `payment_method` (obbligatorio: `CONTANTI`, `POS`, `BONIFICO`), `receipt_reference` (opzionale), `notes` (opzionale) e le voci intere selezionate (`tariff_ids[]`, `extra_periods[{year, month}]`, `meals_periods[{year, month}]`).
  - In transazione atomica crea 1 riga in `afterschool_payments`, N righe in `afterschool_payment_allocations`, imposta `is_paid = true` + `paid_at = payment_date` sui `student_monthly_tariffs` saldati e sincronizza i flag di riepilogo su `student_monthly_settlements`.
- **Storno incasso (`DELETE /api/payments/movements/:paymentId`)** (`ADMIN`, `OFFICE`):
  - Elimina in transazione il movimento in `afterschool_payments` (cascade sulle allocazioni), riporta `is_paid = false` / `paid_at = NULL` sui pacchetti collegati e risincronizza `student_monthly_settlements`.

#### Bilancio Mensile Doposcuola per Cassa & KPI Dashboard Admin (`GET /api/reports/financial-monthly`)
- `[Scelta progettuale proposta]` **Separazione netta tra KPI Doposcuola mensili e Bilancio Corsi**: le 4 KPI card superiori di `/admin/dashboard` espongono **esclusivamente il Doposcuola del mese selezionato (per cassa)** — *Entrate Incassate (Cassa)*, *Uscite (Cassa)*, *Margine Netto Doposcuola*, *Pasti Confermati* — senza mai sommare flussi mensili del doposcuola con saldi cumulativi plurimensili dei corsi.
- **Entrate effettive del mese (`actual`)**: somma di `afterschool_payments.total_amount` con `payment_date BETWEEN fromDate AND toDate`, con breakdown per `allocation_type` (`PACKAGE`, `EXTRA`, `MEALS`) e per `payment_method`.
- **Maturato del mese (`expected`)**: pacchetti assegnati nel mese `M` + extra/pasti maturati dalle sole presenze `status = 'PRESENT'` del mese `M`.
- **Da incassare (`pending`)**: residui ancora aperti del mese `M` (pacchetti `is_paid = false` + extra/pasti non saldati) con indicatore separato degli arretrati pregressi aperti (`< (Y, M)`).
- **Uscite del mese (`expenses`)**: note spese doposcuola (`afterschool_expenses` con `expense_date` nel mese) + costo turni docenti doposcuola svolti nel mese (`teacher_shifts.shift_date <= oggi`, o tutto il mese se mese passato — scelta confermata dall'utente).

---

### 5.2 Corsi: Stato Concluso, Spese, Pagamenti Docenti e Bilancio per Corso (`D15`)

#### Stato Corso Concluso
- Aggiunta su `projects`: `is_manually_closed BOOLEAN NOT NULL DEFAULT false`, `closed_at DATE`.
- Regola unica (usata in lista corsi, dettaglio corso, report operativo e bilancio admin):
  - `is_concluded = (is_manually_closed === true) || (end_date !== null && end_date < todayStr)` (confronto stretto `< todayStr`, così un corso che termina il `31/12/2026` risulta *In corso* fino al `31/12` incluso e *Concluso* dal `01/01/2027`, salvo chiusura manuale).
- Endpoint `PATCH /api/projects/:id/close` (`ADMIN`, `OFFICE`) per chiudere manualmente o riaprire un corso.

#### Spese Corso & Pagamenti Docenti (Migrazione `016`)
- **`course_expenses`**: `id`, `project_id`, `expense_date`, `category ('MATERIALI' | 'ALTRO')`, `amount`, `description`, `receipt_reference`, `created_by`, timestamps.
- **`course_teacher_payments`**: `id`, `project_id`, `user_id`, `payment_date`, `amount`, `payment_method ('CONTANTI' | 'POS' | 'BONIFICO')`, `receipt_reference`, `notes`, `created_by`, timestamps.
- **`course_installments`**: aggiunta colonna `receipt_reference VARCHAR(120)` + validazione metodo obbligatorio (`CONTANTI`, `POS`, `BONIFICO`) sui nuovi incassi rata / "Salda Tutto".

#### Scheda Bilancio per Singolo Corso & Report Operativo Corsi
Esposta sia in `GET /api/projects/:id/balance` (scheda dettaglio corso `/projects/:id`) sia in `GET /api/reports/courses-balance` (sezione dedicata in `/admin/dashboard`, indipendente dal selettore mese del doposcuola e filtrabile per stato `Tutti | In corso | Conclusi` — `[Scelta progettuale proposta]`):
- **Quote incassate**: `SUM(course_installments.amount WHERE status = 'PAID')` per quel corso.
- **Rimanenze da incassare**: `SUM(course_installments.amount WHERE status = 'PENDING')`.
- **Spese materiali / altro**: `SUM(course_expenses.amount)`.
- **Compensi docenti**:
  - *Pattuito (riferimento)*: `SUM(project_teachers.assigned_hours * project_teachers.hourly_rate)`.
  - *Pagato effettivo*: `SUM(course_teacher_payments.amount)`.
- **Totale uscite corso**: `spese_materiali + pagamenti_docenti_effettivi`.
- **Saldo finale corso**: `quote_incassate - totale_uscite_corso` (visibile solo ad `ADMIN`, mentre `OFFICE` può registrare spese e pagamenti su `/projects/:id`). `[Scelta progettuale proposta: OFFICE può inserire/visualizzare spese e pagamenti docente nella scheda corso per operatività quotidiana, mentre il riepilogo economico consolidato in /admin/dashboard resta esclusivo ADMIN come da D8]`
- **Report operativo mensile (`GET /api/reports/operational-monthly` / `/course-reports`)** `[Scelta progettuale proposta]`: un corso compare tra i *Corsi conclusi nel mese* solo se `is_concluded = true` e la sua data effettiva di chiusura (`CASE WHEN is_manually_closed THEN COALESCE(closed_at, end_date) ELSE end_date END`) ricade nel mese selezionato; la tabella mostra sia il compenso docente **pattuito** sia quanto **già pagato** tramite `course_teacher_payments`.

---

### 5.3 Tessera ARCI Fissa 30/09, Codici Interni & Anni Dinamici (`D16`)

- **Regola ARCI (`src/utils/arciCard.js` + `core/utils/arci-card.util.ts`)**:
  - Anno sociale dal **1° ottobre** al **30 settembre** successivo.
  - Se un'iscrizione/rinnovo avviene in data `D`:
    - `mese(D) >= 10` → anno sociale `YYYY/(YYYY+1)`, scadenza obbligatoria `(YYYY+1)-09-30`.
    - `mese(D) <= 9` → anno sociale `(YYYY-1)/YYYY`, scadenza obbligatoria `YYYY-09-30`.
  - Se viene passato un `anno_tessera_arci` (es. `"2026/2027"` o `"2026"`), il backend calcola e impone sempre il `30/09` corrispondente (`2027-09-30`), ignorando qualsiasi data libera inviata dal client.
  - Applicata in modo identico sia ai **bambini doposcuola** (`students`) sia agli **studenti corsi** (`course_students`). In UI il campo data scadenza non è editabile (mostrato in sola lettura con selettore dell'anno sociale).
- **Codici interni pacchetti**: rimossi il badge `pkg.code` dalla tabella e l'input codice dal modal creazione in `AfterschoolPackagesTableComponent` (il backend genera/gestisce `code` internamente se omesso).
- **Selettori anno dinamici**: utility condivisa `getSelectableYears(startYear = 2024, futureOffset = 2)` applicata a tutti i 6 componenti frontend che oggi hardcodano `[2024..2028]`.

---

### 5.4 Anagrafica Minori, Deleghe al Ritiro & Consensi PDF (`D17`)

#### Modello Dati (Migrazione `017`)
- **`students`**: aggiunta `possiede_tessera`, `numero_tessera_arci`, `anno_tessera_arci`, `data_scadenza_tessera`, `emergency_contact_name`, `emergency_contact_phone`, `emergency_contact_relation`. Riutilizzo della colonna esistente `giorni_abbonamento SMALLINT[]` come **Settimana tipo opzionale** (Lun–Ven, `1..5`), con **azzeramento preventivo in migrazione `017`** (`UPDATE students SET giorni_abbonamento = '{}';` — **decisione utente**) per eliminare i vecchi valori di settembre 2026 ed evitare inserimenti accidentali di ex iscritti al primo utilizzo di *"Popola da Settimana Tipo"*.
- **`student_pickup_delegates`**: `id`, `student_id`, `nome`, `cognome`, `relazione`, `telefono`, `documento_tipo`, `documento_numero`, `note`, timestamps.
- **`student_consents`**: `id`, `student_id`, `consent_type ('PHOTO_VIDEO' | 'EXITS_TRANSPORT' | 'PRIVACY')`, `is_signed`, `signed_date`, `file_path`, `file_original_name`, `notes`, timestamps, `UNIQUE(student_id, consent_type)`.

#### Regole di Validazione & Salvataggio (Decisione utente — Opzione 1)
- **Validazione tutore obbligatorio**: in `POST /api/students` e `PUT /api/students/:id` deve essere presente almeno un tutore con `first_name`, `last_name` e `phone` validi. Vengono respinti segnaposto vuoti o fittizi (es. match case-insensitive su `n/d`, `nn`, `nessun tutore`, `sconosciuto`, `madre ...`, `-`, telefoni con meno di 6 cifre numeriche).
- **Flag `is_anagrafica_incompleta`**: calcolato lato backend in `GET /api/students` (vero se mancano tutori validi o ci sono ancora segnaposto storici), così la lista `/anagrafica` espone un badge ambra e un filtro rapido **"Anagrafica incompleta"** per bonificare tutti i vecchi record prima di gennaio.
- **Endpoint autonomi per Deleghe e Consensi PDF (`ADMIN`, `OFFICE`)**:
  - `GET/POST/PUT/DELETE /api/students/:id/delegates(/:delegateId)`: CRUD autonomo delle persone autorizzate al ritiro, eseguibile anche se i dati anagrafici storici non sono ancora stati bonificati.
  - `GET /api/students/:id/consents`, `POST /api/students/:id/consents/:type` (multipart con `multer`, PDF opzionale + `is_signed`, `signed_date`, `notes`), `GET /api/students/:id/consents/:type/file` (streaming protetto da JWT con `Content-Type: application/pdf`), `DELETE /api/students/:id/consents/:type/file`.
  - Sicurezza upload: massimo `10 MB`, estensione `.pdf`, MIME `application/pdf`, verifica magic bytes `%PDF-` sui primi 5 byte, salvataggio con nome UUID in `UPLOADS_DIR/consents` (volume Docker `primola_uploads:/app/uploads`, mai servito staticamente da Nginx).

---

### 5.5 Presenze a 3 Stati, Calendario & Vista Docente Ridotta (`D18`, agg. `D6a` e `D13`)

#### Tre Stati su `attendances` (Migrazione `017`)
- Colonna `status VARCHAR(20) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'PRESENT', 'ABSENT'))`.
- Backfill non distruttivo: `is_present = true -> 'PRESENT'`, `is_present = false AND date < CURRENT_DATE -> 'ABSENT'`, `is_present = false AND date >= CURRENT_DATE -> 'PLANNED'`.
- Invarianti applicativi:
  - `is_present` viene sempre mantenuto sincronizzato a `(status === 'PRESENT')`.
  - Quando `status !== 'PRESENT'`, `canteen_used` viene forzato a `false`.
  - Tutti i report, i conteggi mensa e i calcoli di giorni extra contano **esclusivamente** `status = 'PRESENT'` (e `status = 'PRESENT' AND canteen_used = true` per i pasti).

#### Vista Docente Ridotta & Privacy Minori (Decisione utente)
- **Aggiornamento D6a**: un utente solo `TEACHER` può ora confermare sia **`status` (`PRESENT` / `ABSENT` / `PLANNED`)** sia **`canteen_used` (Pasto Sì/No)** sugli studenti già previsti nel giorno. Resta vietata l'aggiunta o rimozione studenti, l'accesso a `/api/students`, `/api/payments`, `/api/reports/financial-monthly`, `/api/afterschool/expenses`.
- **Filtro per turno assegnato (`teacher_shifts`)**:
  - `GET /api/attendances/expected?date=YYYY-MM-DD`:
    - Se solo `TEACHER`, il backend verifica `EXISTS (SELECT 1 FROM teacher_shifts WHERE user_id = $1 AND shift_date = $2)`.
    - Se **non** ha turno: restituisce `{ has_shift: false, records: [] }` (nessun dato minore trasmesso). La UI mostra *"Nessun turno assegnato per questa data"*.
    - Se **ha** turno (inclusi turni passati propri per eventuali correzioni dimenticate): restituisce `{ has_shift: true, records: [...] }` includendo per ogni bambino: `status`, `is_present`, `canteen_used`, `allergeni_note` (in evidenza), `pickup_delegates[]`, `emergency_contact` (`name`, `phone`, `relation`), `main_tutor_name`, `main_tutor_phone`, e stato copertura giorni mese (`days_present_month`, `covered_days_month`, `package_alert_state: 'OK' | 'OVER_PACKAGE' | 'NO_PACKAGE'`). **Nessun importo in Euro**.
    - Per `ADMIN` e `OFFICE`, `has_shift` è sempre `true` e i dati sono sempre visibili per qualsiasi data.
  - `POST /api/attendances/bulk`: se solo `TEACHER`, verifica che l'utente abbia un turno su ogni data presente nel payload (altrimenti `403 Forbidden`) e limita l'update agli studenti già presenti in `attendances` per quella data.
  - `GET /api/afterschool/week-summary`: per utenti solo `TEACHER`, nei giorni in cui l'educatore non è in turno oscura `allergeni_note` e i dettagli dei singoli bambini (mostra solo i turni e il conteggio aggregato dei bambini previsti).

#### Avviso Giorni Extra vs Senza Pacchetto
- Se `covered_days_month > 0 && days_present_month > covered_days_month` → `package_alert_state = 'OVER_PACKAGE'` (badge evidente `⚠️ Extra 21/20` visibile sia a `TEACHER` che a `OFFICE`/`ADMIN`).
- Se `covered_days_month === 0 && days_present_month > 0` → `package_alert_state = 'NO_PACKAGE'` (badge neutro *"Senza pacchetto"* visibile **solo** a `OFFICE`/`ADMIN`, nascosto al `TEACHER` per evitare falsi allarmi a inizio mese).

#### Calendario Settimanale & Settimana Tipo
- `GET /api/afterschool/week-summary` aggiunge per ogni giorno:
  - `missing_teacher_warning = (students.length > 0 && shifts.length === 0)` → alert rosso in evidenza nel calendario.
  - `unconfirmed_count = COUNT(status === 'PLANNED')` → badge *"X da confermare"* visibile a segreteria/admin.
- `POST /api/afterschool/copy-previous-students`: inserisce sempre con `status = 'PLANNED'`, `is_present = false`, `canteen_used = false`, salta festività e chiusure, e restituisce `package_warnings[]` per ogni bambino che, sommando i giorni già presenti/pianificati nel mese, supera `covered_days` del pacchetto mensile assegnato (quando `covered_days > 0`).
- **Nuovo endpoint `POST /api/afterschool/populate-typical-week`** (`ADMIN`, `OFFICE`): popola i giorni Lun–Ven della settimana target (saltando festività nazionali e `closure_days`) per ogni studente che ha configurato `giorni_abbonamento` (settimana tipo), con `ON CONFLICT (student_id, date) DO NOTHING`, `status = 'PLANNED'`, `canteen_used = false`, restituendo `inserted_count` e `package_warnings[]`.

---

### 5.6 Infrastruttura, Sicurezza & Script Go-Live (Solo nel Repository)

- **`docker-compose.yml`**:
  - Porta frontend vincolata a `127.0.0.1:${PRIMOLA_WEB_PORT:-8082}:80` (non più esposta su `0.0.0.0`).
  - Volume nominato `primola_uploads:/app/uploads` montato su `primola_backend` con `UPLOADS_DIR=/app/uploads`.
- **`scripts/setup_tailscale_https.sh`**: configura `tailscale serve --bg http://127.0.0.1:${PRIMOLA_WEB_PORT:-8082}` con controlli preliminari su stato daemon Tailscale e MagicDNS/HTTPS abilitati.
- **`scripts/backup_daily.sh`**:
  - Esegue `pg_dump` compresso (`gzip -9`) del container `primola_postgres` + archivio `tar.gz` del volume/cartella `uploads` (`primola_uploads`).
  - Mantiene retention locale configurabile (default 30 giorni giornalieri + 12 mensili).
  - Se `RCLONE_REMOTE` è configurato (es. `gdrive:PrimolaBackups`), sincronizza automaticamente entrambi i file su Google Drive con `rclone copy` e log chiaro di esito.
- **`scripts/verify_restore.sh`**:
  - Prende l'ultimo (o uno specificato) `.sql.gz`, crea un database temporaneo `primola_restore_test` dentro `primola_postgres`, esegue il ripristino completo, verifica che le tabelle critiche (`users`, `students`, `attendances`, `afterschool_payments`, `projects`) esistano e siano interrogabili con conteggio righe, e distrugge il database temporaneo in `trap EXIT`.
- **`scripts/cleanup_demo_data.sh`** (conforme a **D10**):
  - Modalità `--dry-run` di default (solo stampa dei record individuati); richiede `--execute` esplicito per modificare il DB.
  - Invoca obbligatoriamente il backup preventivo prima di qualsiasi `DELETE`; se il backup fallisce, esce immediatamente.
  - Prima di toccare `admin@primola.it` o `staff@primola.it`, verifica che esista almeno un altro utente nel gruppo `ADMIN` con `status = 'ACTIVE'`; se non esiste, **rifiuta di eliminare gli account demo** e stampa istruzioni su come creare prima l'utente reale.
  - Elimina in transazione solo i record demo espliciti (`Rossi Mario`, corso `brcciali macrame` / `bracciali macrame` match esplicito e confermato nel dry-run).
- **`docs/setup_docker_debian.md`**: aggiornato con la procedura completa passo-passo (Tailscale HTTPS, cron giornaliero, configurazione `rclone` Google Drive, prova ripristino, pulizia pre-go-live).

---

## 6. Cosa Resta in Mano a Chi Pianifica / Implementa

- Scelta dei dettagli visivi Tailwind/layout delle card responsive e delle modali (nel rispetto dello stile già usato in `primola_frontend`).
- Struttura interna di helper, DTO, nomi dei componenti secondari e suddivisione dei file di test Jest/Vitest.
- Disegno puntuale dei task e parallelizzazione dei worker `swarm` (conforme a `.gemini/rules.md` Regola 8: worker di implementazione su Hydrogen medium, worker di verifica su Flash medium).
- Verifica dell'eventuale retrocompatibilità dei test esistenti in `Primola_Backend` e `primola_frontend` (es. response shape di `GET /api/attendances/expected` e `GET /api/reports/financial-monthly`).
