#!/usr/bin/env bash
set -Eeuo pipefail

# Bess Radar Marine — rapport NVIDIA quotidien
# Secrets requis uniquement dans l’environnement du serveur :
#   SUPABASE_URL
#   SUPABASE_API_KEY (clé service-role/secret, jamais côté client)
# Optionnel : NVIDIA_FUNCTION_JWT (sinon SUPABASE_API_KEY est utilisé pour l’appel)

: "${SUPABASE_URL:?SUPABASE_URL est requis}"
: "${SUPABASE_API_KEY:?SUPABASE_API_KEY est requis}"

BASE_URL="${SUPABASE_URL%/}"
FUNCTION_URL="${BASE_URL}/functions/v1/nvidia-proxy"
REPORTS_URL="${BASE_URL}/rest/v1/ai_risk_reports"
ALERTS_URL="${BASE_URL}/rest/v1/maritime_alerts"
AUTH_KEY="${NVIDIA_FUNCTION_JWT:-$SUPABASE_API_KEY}"
LOOKBACK_MINUTES="${LOOKBACK_MINUTES:-1440}"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT

payload_file="$work_dir/payload.json"
response_file="$work_dir/response.json"

cat > "$payload_file" <<JSON
{
  "ports": ["abidjan", "pointe-noire", "offshore"],
  "sources": ["terrestrial", "satellite"],
  "lookbackMinutes": ${LOOKBACK_MINUTES},
  "minSpeedKnots": 0.5,
  "congestionRadiusKm": 5,
  "question": "Analyse les dernières positions AIS d’Abidjan, Pointe-Noire et du golfe de Guinée. Réponds en français avec exactement les rubriques Synthèse, Anomalies, Congestion, Actions recommandées et Limites des données. Distingue les observations des hypothèses et n’invente aucun navire."
}
JSON

http_status="$(curl --silent --show-error \
  --output "$response_file" \
  --write-out '%{http_code}' \
  --max-time 90 \
  --request POST "$FUNCTION_URL" \
  --header "Authorization: Bearer ${AUTH_KEY}" \
  --header "apikey: ${AUTH_KEY}" \
  --header 'Content-Type: application/json' \
  --data-binary "@$payload_file")"

if [[ "$http_status" != "200" ]]; then
  echo "NVIDIA_PROXY_HTTP_STATUS=${http_status}"
  python3 - "$response_file" <<'PY'
import json, sys
try:
    body = json.load(open(sys.argv[1], encoding="utf-8"))
    print("ERROR=" + str(body.get("error", "Réponse non JSON")))
    if body.get("detail"):
        print("DETAIL=" + str(body["detail"])[:300])
except Exception:
    print("ERROR=Réponse Edge Function illisible")
PY
  exit 1
fi

python3 - "$response_file" <<'PY'
import json, sys
body = json.load(open(sys.argv[1], encoding="utf-8"))
if not isinstance(body.get("analysis"), str) or not body["analysis"].strip():
    raise SystemExit("Réponse NVIDIA sans champ analysis exploitable")
print("NVIDIA_PROXY_HTTP_STATUS=200")
print("POSITIONS_ANALYSED=" + str(body.get("positionsCount", 0)))
print("MODEL=" + str(body.get("model", "unknown")))
PY

# Archivage du rapport : cette écriture reste côté serveur, avec la clé protégée.
python3 - "$response_file" "$REPORTS_URL" "$SUPABASE_API_KEY" "$LOOKBACK_MINUTES" <<'PY'
import json, sys, urllib.request
response_path, url, api_key, lookback = sys.argv[1:]
body = json.load(open(response_path, encoding="utf-8"))
row = {
    "generated_at": body.get("generatedAt"),
    "model": body.get("model", "unknown"),
    "ports": ["abidjan", "pointe-noire", "offshore"],
    "sources": ["terrestrial", "satellite"],
    "lookback_minutes": int(lookback),
    "positions_count": int(body.get("positionsCount", 0) or 0),
    "analysis": body["analysis"],
    "usage": body.get("usage"),
    "status": "completed",
}
request = urllib.request.Request(
    url,
    data=json.dumps(row).encode(),
    method="POST",
    headers={
        "apikey": api_key,
        "Authorization": "Bearer " + api_key,
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    },
)
try:
    with urllib.request.urlopen(request, timeout=30) as response:
        if response.status not in (200, 201, 204):
            raise RuntimeError(f"archivage HTTP {response.status}")
except Exception as exc:
    print("REPORT_ARCHIVE_WARNING=" + str(exc)[:240])
PY

# Contrôle des alertes non acquittées des dernières 24 h.
python3 - "$ALERTS_URL" "$SUPABASE_API_KEY" <<'PY'
import json, sys, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
base, api_key = sys.argv[1:]
params = urllib.parse.urlencode({
    "select": "id,severity,alert_type,title,mmsi,port,detected_at",
    "severity": "in.(high,critical,warning)",
    "acknowledged_at": "is.null",
    "detected_at": "gte." + (datetime.now(timezone.utc) - timedelta(days=1)).isoformat(),
    "order": "detected_at.desc",
    "limit": "50",
})
request = urllib.request.Request(
    base + "?" + params,
    headers={"apikey": api_key, "Authorization": "Bearer " + api_key},
)
try:
    with urllib.request.urlopen(request, timeout=30) as response:
        alerts = json.load(response)
    print("OPEN_ALERTS=" + str(len(alerts)))
    for alert in alerts:
        print("ALERT=" + json.dumps({
            "severity": alert.get("severity"),
            "type": alert.get("alert_type"),
            "title": alert.get("title"),
            "mmsi": alert.get("mmsi"),
            "port": alert.get("port"),
        }, ensure_ascii=False, separators=(",", ":")))
except Exception as exc:
    print("ALERT_CHECK_WARNING=" + str(exc)[:240])
PY
