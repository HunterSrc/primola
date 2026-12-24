#!/bin/bash
set -euo pipefail

# ==============================================================================
# Configurazione Tailscale HTTPS (reverse proxy verso primola_frontend locale)
# Espone http://127.0.0.1:${PRIMOLA_WEB_PORT:-8082} su https://<node>.<tailnet>.ts.net
# ==============================================================================

PRIMOLA_WEB_PORT="${PRIMOLA_WEB_PORT:-8082}"
TARGET_URL="http://127.0.0.1:${PRIMOLA_WEB_PORT}"

if ! command -v tailscale >/dev/null 2>&1; then
  echo "[ERRORE] Comando 'tailscale' non trovato. Installa Tailscale prima di procedere." >&2
  exit 1
fi

echo "[Tailscale] Verifica stato connessione..."
if ! tailscale status >/dev/null 2>&1; then
  echo "[ERRORE] Tailscale non risulta connesso o attivo. Esegui 'sudo tailscale up' e riprova." >&2
  exit 1
fi

echo "[Tailscale] Configurazione serve HTTPS -> ${TARGET_URL}..."
tailscale serve --bg "${TARGET_URL}"

TS_DNS=""
if command -v python3 >/dev/null 2>&1; then
  TS_DNS=$(tailscale status --json 2>/dev/null | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
    dns = data.get("Self", {}).get("DNSName", "")
    print(dns.rstrip("."))
except Exception:
    pass
' || true)
fi

if [ -n "${TS_DNS}" ]; then
  echo "[Tailscale] Servizio attivo su: https://${TS_DNS}"
else
  echo "[Tailscale] Servizio configurato. Verifica URL con 'tailscale serve status':"
  tailscale serve status
fi
