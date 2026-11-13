#!/usr/bin/env bash
# Håller MXEX:s Supabase-projekt vaket: gratisprojekt pausas efter en vecka utan aktivitet.
# Ett litet databasanrop var femte dygn (med appens publika nyckel). Körs av cron.
cd "$(dirname "$0")/.." || exit 1
URL=$(grep -oE "https://[a-z0-9]+\.supabase\.co" src/config.ts | head -1)
KEY=$(grep -oE "sb_publishable_[A-Za-z0-9_-]+" src/config.ts | head -1)
KOD=$(curl -s -m 30 -o /dev/null -w '%{http_code}' "$URL/rest/v1/user_state?select=user_id&limit=1" -H "apikey: $KEY" -H "Authorization: Bearer $KEY")
echo "$(date '+%F %T') $KOD" >> "$HOME/mxex/hall-vaken.log"
tail -n 60 "$HOME/mxex/hall-vaken.log" > "$HOME/mxex/hall-vaken.log.tmp" && mv "$HOME/mxex/hall-vaken.log.tmp" "$HOME/mxex/hall-vaken.log"
