#!/system/bin/sh
# Update geoip.dat and geosite.dat in /data/adb/dae/assets/

MODDIR="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
. "$MODDIR/scripts/common.sh"

load_module_conf

geoip_url="${1:-$DAE_GEOIP_URL}"
geosite_url="${2:-$DAE_GEOSITE_URL}"

tmp_geoip="$RUN_DIR/geoip.dat.tmp"
tmp_geosite="$RUN_DIR/geosite.dat.tmp"

log_msg "service" "Updating geoip.dat from $geoip_url"
if ! http_get "$geoip_url" "$tmp_geoip"; then
  rm -f "$tmp_geoip"
  json_err "Failed to download geoip.dat"
  exit 1
fi

log_msg "service" "Updating geosite.dat from $geosite_url"
if ! http_get "$geosite_url" "$tmp_geosite"; then
  rm -f "$tmp_geoip" "$tmp_geosite"
  json_err "Failed to download geosite.dat"
  exit 1
fi

if [ ! -s "$tmp_geoip" ] || [ ! -s "$tmp_geosite" ]; then
  rm -f "$tmp_geoip" "$tmp_geosite"
  json_err "Downloaded geodata file is empty"
  exit 1
fi

mv "$tmp_geoip" "$ASSETS_DIR/geoip.dat"
mv "$tmp_geosite" "$ASSETS_DIR/geosite.dat"
log_msg "service" "GeoData updated successfully"

if is_pid_running "$DAE_PID_FILE"; then
  "$MODDIR/scripts/dae.service.sh" reload >/dev/null 2>&1 || true
fi

json_ok "{\"geoip_size\":$(wc -c < "$ASSETS_DIR/geoip.dat" | tr -d ' '),\"geosite_size\":$(wc -c < "$ASSETS_DIR/geosite.dat" | tr -d ' ')}"
