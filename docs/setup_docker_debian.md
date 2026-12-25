# Guida al Setup di Produzione su Debian & Docker

Questa guida descrive passo-passo la configurazione dell'ambiente su un server **Debian (11 Bullseye o 12 Bookworm)**: installazione di Docker, avvio del container PostgreSQL persistente, configurazione del backend e pianificazione dei backup mensili con rotazione.

---

## 1. Prerequisiti & Installazione Docker su Debian

Se la macchina Debian è nuova, esegui i comandi ufficiali per installare Docker Engine e Docker Compose plugin:

```bash
# 1. Aggiorna i pacchetti di sistema
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg lsb-release

# 2. Aggiungi la chiave GPG ufficiale di Docker
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

# 3. Aggiungi il repository Docker per Debian
echo \
  "deb [arch="$(dpkg --print-architecture)" signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/debian \
  "$(. /etc/os-release && echo "$VERSION_CODENAME")" stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

# 4. Installa Docker, Docker Compose e CLI
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# 5. (Opzionale ma consigliato) Permetti al tuo utente di eseguire docker senza sudo
sudo usermod -aG docker $USER
newgrp docker
```

Verifica l'installazione:
```bash
docker --version
docker compose version
```

---

## 2. Preparazione e Avvio del Database con Docker Compose

Nella cartella principale del progetto:

### Passo 2.1: Configurare le Variabili d'Ambiente
Copia il file di configurazione d'esempio per Docker:
```bash
cp .env.docker.example .env
```
Modifica `.env` impostando una password sicura per il DB:
```ini
POSTGRES_DB=primola
POSTGRES_USER=postgres
POSTGRES_PASSWORD=la_tua_password_super_segreta
```

### Passo 2.2: Avviare il Container PostgreSQL
Esegui:
```bash
docker compose up -d
```

> **Come funziona la persistenza e l'inizializzazione:**
> - Il volume `primola_pgdata` conserva i dati anche se il container viene fermato o aggiornato (`docker compose down`).
> - Al primo avvio in assoluto, Docker esegue automaticamente `01_schema.sql` e `02_seed.sql` per creare tabelle, indici e dati iniziali. Nei successivi avvii questi script non verranno rieseguiti per non sovrascrivere i dati.

### Passo 2.3: Verifica Stato
```bash
# Controlla lo stato del container
docker compose ps

# Visualizza i log di PostgreSQL
docker compose logs -f primola_postgres
```

---

## 3. Configurazione del Backend Node.js per puntare al Container

Nel file di configurazione del backend (`Primola_Backend/.env`):

```ini
PORT=3000
# Utilizza la password configurata nel file .env di Docker
DATABASE_URL=postgresql://postgres:la_tua_password_super_segreta@localhost:5432/primola
JWT_SECRET=genera_una_stringa_lunga_e_casuale_per_il_jwt
```

Se il backend gira direttamente sull'host Debian, può collegarsi direttamente a `localhost:5432` perché la porta è esposta nel `docker-compose.yml`.

---

## 4. Esporre l'Applicazione in HTTPS con Tailscale

Nel `docker-compose.yml`, il frontend (`primola_frontend`) è esposto **solo su localhost** (`127.0.0.1:${PRIMOLA_WEB_PORT:-8082}:80`) e il backend monta il volume persistente `primola_uploads` su `/app/uploads` (`UPLOADS_DIR=/app/uploads`) per i PDF dei consensi.

Per esporre l'app in HTTPS sulla tailnet aziendale tramite Tailscale Serve:

```bash
chmod +x scripts/setup_tailscale_https.sh
./scripts/setup_tailscale_https.sh
```

Lo script verifica `tailscale status`, configura `tailscale serve --bg http://127.0.0.1:${PRIMOLA_WEB_PORT:-8082}` e stampa l'URL attivo `https://<node>.<tailnet>.ts.net`.

---

## 5. Pianificazione dei Backup Giornalieri, Google Drive (`rclone`) e Restore Test

Nella cartella `scripts/` sono disponibili gli script operativi di produzione:
- `scripts/backup_daily.sh`: dump compresso PostgreSQL (`pg_dump | gzip -9`), archivio del volume `primola_uploads` (`tar czf`), retention locale (**14 giornalieri + 12 mensili**) e copia cifrata su Google Drive tramite `rclone copy` su remote `crypt`.
- `scripts/verify_restore.sh`: test **non-distruttivo** di ripristino su database temporaneo `primola_restore_test` (verifica conteggi di `users`, `students`, `attendances`, `afterschool_payments`, `projects`, `audit_logs`, `board_messages`, integrità ed estrazione di `uploads_*.tar.gz`, e rimozione automatica del DB temporaneo).
- `scripts/backup_monthly.sh` / `scripts/restore_db.sh`: utility legacy per backup/restore manuale.

### Passo 5.1: Rendere gli Script Eseguibili
Dalla cartella del progetto:
```bash
chmod +x scripts/setup_tailscale_https.sh scripts/backup_daily.sh scripts/verify_restore.sh scripts/cleanup_demo_data.sh
```

### Passo 5.2: Creare la Directory di Destinazione
```bash
sudo mkdir -p /srv/backup-app
sudo chown $USER:$USER /srv/backup-app
```

### Passo 5.3: Configurare `rclone` con Remote Cifrato (`crypt`) per Google Drive (Consigliato)
1. Installa `rclone` (`sudo apt-get install -y rclone`) e configura prima il remote base Google Drive chiamato `gdrive` con `rclone config`.
2. Sempre con `rclone config`, crea un secondo remote di tipo **`crypt`** (es. `gdrive-crypt`) che punti a `gdrive:primola-backups-crypt` con cifratura file e nomi file abilitata (`REQUIRE_RCLONE_CRYPT=true` è attivo di default in `backup_daily.sh` e blocca l'invio su remote non cifrati).
3. Imposta la variabile `RCLONE_REMOTE="gdrive-crypt:"` (o `gdrive-crypt:prod`). Se `RCLONE_REMOTE` non è impostata, `backup_daily.sh` esegue solo il backup locale.

### Passo 5.4: Test Manuale del Backup e Verifica Restore
```bash
# 1. Esegui un backup completo (DB + uploads) con copia cifrata su Drive
RCLONE_REMOTE="gdrive-crypt:" ./scripts/backup_daily.sh

# 2. Verifica in modo non-distruttivo che il dump DB e l'archivio uploads siano ripristinabili
./scripts/verify_restore.sh
```

### Passo 5.5: Schedulare il Backup Giornaliero con Crontab
Apri l'editor cron per il tuo utente:
```bash
crontab -e
```

Aggiungi la riga seguente in fondo al file:
```cron
# Backup giornaliero Primola alle ore 02:00 (con copia cifrata Google Drive via rclone)
0 2 * * * RCLONE_REMOTE="gdrive-crypt:" /bin/bash /percorso/assoluto/del/progetto/primola/scripts/backup_daily.sh >> /var/log/primola_backup.log 2>&1
```
*(Sostituisci `/percorso/assoluto/del/progetto/primola` con il percorso reale sulla macchina, ad esempio `/opt/primola` o `/home/debian/primola`)*.

---

## 6. Checklist Go-Live: Pulizia Dati Demo (`cleanup_demo_data.sh`)

Prima del Go-Live, rimuovi i dati dimostrativi (`admin@primola.it`, `staff@primola.it`, studente `Rossi Mario`, corso `bracciali macrame`) seguendo questa sequenza:

1. **Crea prima almeno un utente `ADMIN` reale** (diverso da `admin@primola.it`) dall'interfaccia web. Lo script verifica questo requisito e si blocca se non esiste alcun altro `ADMIN`.
2. **Esegui l'anteprima (`--dry-run`, comportamento predefinito):**
   ```bash
   ./scripts/cleanup_demo_data.sh
   ```
3. **Esegui la pulizia effettiva (`--execute`):**
   ```bash
   ./scripts/cleanup_demo_data.sh --execute
   ```
   Lo script esegue automaticamente un backup preventivo con `backup_daily.sh` (interrompendosi se il backup fallisce) e poi elimina i soli record demo in una singola transazione SQL.

---

## 7. Procedura di Ripristino (Disaster Recovery)

In caso di necessità di ripristinare il database a uno stato precedente:

```bash
# Esegui lo script indicando il file .sql.gz
./scripts/restore_db.sh /var/backups/primola/primola_20261101_030000.sql.gz
```

Lo script chiederà conferma esplicita prima di sovrascrivere i dati nel container.

---

## 8. Comandi Utili per la Gestione Quotidiana

```bash
# Fermare il DB senza perdere dati
docker compose stop

# Riavviare il DB
docker compose start

# Accedere alla shell psql direttamente nel container
docker exec -it primola_postgres psql -U postgres -d primola

# Vedere lo spazio occupato dal volume dati
docker system df -v
```
