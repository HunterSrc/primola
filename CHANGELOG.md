## Release v4.1.0 - 2026-12-29

- **feat(calendar,mobile)**: migliorata l'usabilità mobile del **Calendario Doposcuola** (`/afterschool-calendar`) sotto `md` (`768px`):
  - navigatore settimana esteso al `100%` con frecce fisse `44×44px` ai lati e pulsante *Questa Settimana* centrato (`flex-1`)
  - pulsanti *Chiusure* e *Nuovo Turno* su un'unica riga a **2 colonne uguali al `100%`** (`grid-cols-2`) con altezza minima `44px`
  - barra *Azioni Rapide Settimana* trasformata in **menu collassabile chiuso di default su mobile** (sempre espanso su `md+`), con le 3 CTA (*Popola da Settimana Tipo*, *Copia Alunni Sett. Prec.*, *Copia Docenti Sett. Prec.*) disposte su **righe separate con width `100%`**
- **chore(release)**: incremento versione Minor v4.1.0

## Release v4.0.0 - 2026-12-29

- **feat(pwa)**: trasformazione dell'applicazione web in Progressive Web App (PWA) installabile su smartphone Android e iOS senza servizi esterni a pagamento:
  - aggiunta dipendenza `@angular/service-worker@22.2.3` e configurazione `ngsw-config.json` (cache solo App Shell, chiamate `/api/**` sempre online, esclusione `/api/**` e `/api-docs/**` da `navigationUrls`, aggiornamenti silenziosi al successivo riavvio)
  - creato `public/manifest.webmanifest` (`name: "Primola - Gestionale Presenze"`, `short_name: "Primola"`, `display: "standalone"`, `theme_color: "#3857F1"`, `background_color: "#f8fafc"`) e generate icone `192×192` e `512×512` (standard + `maskable`) in `public/icons/`
  - aggiornati meta tag mobile/iOS e link al manifest in `src/index.html`
  - aggiunto `PwaInstallService` e banner leggero `<app-pwa-install-banner />` (prompt nativo su Android/Chrome, istruzioni su 1 riga per iOS Safari, nascosto in modalità standalone e chiusura persistita in `localStorage`) con unit test Vitest
  - aggiornato `nginx.conf` con `Content-Type: application/manifest+json` e `Cache-Control: no-cache, no-store, must-revalidate` per `manifest.webmanifest`, `ngsw-worker.js` e `ngsw.json`
- **chore(release)**: incremento versione Major v4.0.0

## Release v3.5.1 - 2026-12-29

- **fix(mobile)**: audit e coerenza responsive fino a `320px` su tutto il frontend — prevenzione auto-zoom iOS sugli input (`font-size: 16px` sotto `768px`), drawer mobile fluido con backdrop cliccabile, top bar con touch target `44px`, modali scrollabili (`max-h-[90dvh] overflow-y-auto`), tabelle avvolte in `overflow-x-auto`, vista a card mobile su Tariffe Docenti Doposcuola (`/afterschool`), e fix overflow `39px` sui filtri mese/anno di Rendicontazione Doposcuola e Corsi (verificato con Playwright su `320×568` e `390×844`)
- **chore(release)**: incremento versione Patch v3.5.1

## Release v3.5.0 - 2026-12-28

- **feat(db,anagrafica)**: aggiunti i campi a testo libero `indirizzo_residenza` (Indirizzo di Residenza) e `luogo_residenza` (Luogo di Residenza) su `students` (migrazione `019_add_student_address_fields.sql`), repository/API backend, form creazione (`/anagrafica`) e modifica (`/anagrafica/:id/edit`)
- **chore(release)**: incremento versione Minor v3.5.0

## Release v3.4.0 - 2026-12-25

- **feat(db)**: migrazione `018_golive_fixes_audit_and_board.sql` con `receipt_reference` su `afterschool_expenses`, campi reset/disabilitazione su `users` (`DISABLED`), normalizzazione retroattiva tessere ARCI al `30/09`, riallineamento backfill `STORICO`, precaricamento chiusure scolastiche 2026/2027, `audit_logs` (D19), `board_messages` e `board_message_reads` (D20)
- **feat(payments,courses,reports)**: unificazione incassi su `collectPayment` (deprecato `settle` legacy), fix selezione `pkg.id` nel modale di incasso, preselezione esclusiva Saldo Inizio Mese (pacchetti mese corrente + arretrati mesi precedenti), data incasso visibile sui pacchetti, alert giorni passati non confermati (`GET /api/attendances/unconfirmed`), `receipt_reference` su spese doposcuola e fix vista mobile *Docenti Assegnati* nella scheda corso (D19)
- **feat(attendance,calendar,anagrafica)**: selettore a 3 stati (`PLANNED`/`PRESENT`/`ABSENT`) nel Calendario Doposcuola, avvisi `Extra X/Y`, precaricamento vacanze scolastiche (`POST /api/afterschool/closures/preload-school-holidays`), box *Riepilogo Mensa & Allergie del Giorno* in Appello, fix badge e filtro stato tessera ARCI (`VALIDA`/`IN_SCADENZA`/`SCADUTA`/`NESSUNA_TESSERA`), modifica inline delegati al ritiro, correzione default settimana tipo e sanitizzazione `enrollment_fee` per `TEACHER`
- **feat(board,audit,users)**: nuova **Bacheca Comunicazioni** (`/board`, `/api/board`) con stati `DA_GESTIRE` / `LETTO` / `RISOLTO` e avviso non letti all'accesso (D20); **Registro Modifiche** (`/admin/audit-logs`, `/api/audit-logs`) su presenze, pagamenti, anagrafiche e utenti (D19); disattivazione logica utenti (`DISABLED`) al posto della cancellazione fisica e flusso recupero/reset password (`/api/auth/forgot-password`, `/api/users/:id/reset-password`, `/api/auth/change-password`)
- **chore(infra,docs)**: backup giornaliero in `/srv/backup-app` (14 daily / 12 monthly, cron `02:00`), verifica obbligatoria `rclone crypt` (`REQUIRE_RCLONE_CRYPT=true`) con `rclone copy`, verifica integrità `uploads_*.tar.gz` e tabelle `audit_logs`/`board_messages` in `verify_restore.sh`, pulizia demo aggiornata in `cleanup_demo_data.sh` (D21)
- **chore(release)**: incremento versione Minor v3.4.0

## Release v3.3.0 - 2026-12-24

- **feat(payments)**: registro movimenti di cassa doposcuola (`afterschool_payments`), saldo unificato inizio mese con arretrati multi-mese, metodo di pagamento obbligatorio, `receipt_reference` e storno atomico (D14)
- **feat(courses,reports)**: chiusura corso corretta (`end_date < today` o chiusura manuale), spese corso, pagamenti docenti, bilancio per singolo corso e bilancio doposcuola mensile per cassa (D15)
- **feat(arci,ui)**: scadenza tessera ARCI bloccata al `30/09` dell'anno sociale, rimozione codici interni dalla UI pacchetti e selettori anni dinamici (D16)
- **feat(anagrafica)**: validazione tutori obbligatori, badge/filtro anagrafica incompleta, deleghe al ritiro con documento, secondo contatto emergenza, allergie in evidenza, settimana tipo opzionale e consensi firmati con PDF su volume protetto (D17)
- **feat(attendance,calendar,rbac)**: presenze a 3 stati (`PLANNED`/`PRESENT`/`ABSENT`), spunta pasto abilitata per `TEACHER`, vista docente filtrata per turno assegnato in `teacher_shifts`, avvisi calendario e "Popola da Settimana Tipo" (D18)
- **chore(infra)**: binding localhost su porta `8082`, volume `primola_uploads`, script Tailscale HTTPS, backup giornaliero DB+uploads su Drive, test di ripristino non distruttivo e pulizia sicura dati demo

## Release v3.2.0 - 2026-11-22

- **feat(reports)**: separazione della rendicontazione doposcuola e corsi

## Release v3.1.0 - 2026-11-21

- **feat(mobile)**: aggiunta vista responsive a card mobile per Elenco Corsi (`/projects`) e lista Studenti Iscritti nel Dettaglio Corso (`/projects/:id`)
- **chore(release)**: incremento versione Minor v3.1.0

## Release v3.0.0 - 2026-11-21

- **feat(course-students)**: nuova anagrafica dedicata Studenti Corsi (`/course-students`, `/api/course-students`) con 10 campi completi, gestione tessera e badge/alert automatici per tessere in scadenza (≤ 30 gg) o scadute (migrazione `015_add_course_students_and_installments.sql`)
- **feat(course-payments)**: iscrizioni multi-corso con piano da 1 a 4 rate non vincolate al mese, interfaccia dedicata Pagamenti Corsi (`/course-payments`, `/api/course-enrollments`) con pagamento singola rata, modifica importo, storno e "Salda Tutto" con tutti i metodi di pagamento
- **feat(projects)**: calcolo automatico di `actual_enrolled` dalle iscrizioni reali, avviso statistico non bloccante per superamento capienza massima (`max_enrolled`), gestione iscritti in scheda corso e fix formattazione/persistenza date di svolgimento
- **feat(dashboard)**: aggiornamento Dashboard Riepiloghi con incassi corsi basati sulle sole rate pagate nel mese e sostituzione del "Previsto" corsi con le **Rimanenze da pagare**
- **chore(release)**: incremento versione Major v3.0.0

## Release v2.3.0 - 2026-11-21

- **feat(anagrafica)**: aggiunto campo email per i genitori/tutori nei form di creazione e modifica studente (con visualizzazione in lista)
- **feat(anagrafica)**: aggiunto campo libero testuale classe e sezione (es. `1°E`) sulla scheda studente
- **feat(anagrafica)**: aggiunte sezioni dedicate per allergeni/preferenze alimentari e vaccinazioni/note varie (migrazione `014_add_student_extra_fields.sql`)
- **chore(release)**: incremento versione v2.3.0

## Release v2.2.1 - 2026-11-18

- **fix(afterschool)**: disattivata la presenza preimpostata di default all'aggiunta di uno studente dal calendario (`is_present: false`)
- **chore(release)**: incremento versione v2.2.1

## Release v2.2.0 - 2026-11-18

- **feat(payments)**: rimozione previsione settimanale dai pagamenti mantenendo pendenze mese precedente (D13)
- **feat(afterschool)**: CTA copia alunni e docenti dalla settimana precedente nel calendario (solo Office/Admin)
- **feat(mobile)**: vista giornaliera mobile del calendario con carosello continuo, swipe left/right e card responsive su Pagamenti, Appello e Anagrafica
- **chore(release)**: incremento versione v2.2.0

## Release v2.1.0 - 2026-11-18

- **feat(nav)**: sidebar accordion con box interna elevata, animazione fluida e chiusura automatica (D12)
- **feat(payments)**: pianificazione mensile giorni doposcuola, decorrenza data pagamento e pendenze pregresse (D11)
- **feat(auth)**: registrazione autonoma utenti, approvazione admin e pulizia login (D10)
- **chore(release)**: allineamento e incremento versione v2.1.0

## Push to main - 2026-11-02 16:46:51

- 8b4d958 feat: spese doposcuola, pacchetti/tariffe, tracciamento pagamenti e rimozione app flutter deprecata (HunterSrc)
- 8e2ffeb docs: manuale operativo dettagliato con screenshot, PDF e aggiornamento analisi funzionale (Dario Marchesi)
- 0ac8b4b feat(reports): bilancio economico mensile admin e rendicontazione operativa office (Dario Marchesi)
- 0cccfe4 feat: calendario doposcuola con turni docenti, bambini, festivi e chiusure (Dario Marchesi)

