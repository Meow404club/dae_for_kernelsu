#!/system/bin/sh
# Shared constants and helpers for dae for KernelSU

SCRIPT_DIR="$(cd "$(dirname "$0")" 2>/dev/null && pwd)"
if [ -z "$MODDIR" ]; then
  if [ -d "/data/adb/modules/dae_for_kernelsu" ]; then
    MODDIR="/data/adb/modules/dae_for_kernelsu"
  else
    MODDIR="$(cd "$SCRIPT_DIR/.." 2>/dev/null && pwd)"
  fi
fi

DATA_DIR="/data/adb/dae"
CONFIG_DIR="$DATA_DIR/config"
CONFIG_D_DIR="$CONFIG_DIR/config.d"
MAIN_CONFIG="$CONFIG_DIR/config.dae"
MODULE_CONF="$DATA_DIR/module.conf"
ADG_DIR="$DATA_DIR/adg"
ADG_CONFIG="$ADG_DIR/AdGuardHome.yaml"
ASSETS_DIR="$DATA_DIR/assets"
LOG_DIR="$DATA_DIR/logs"
RUN_DIR="$DATA_DIR/run"
BACKUP_DIR="$DATA_DIR/backups"

DAE_BIN="$MODDIR/bin/dae"
ADG_DATA_BIN="$DATA_DIR/bin/AdGuardHome"
if [ -x "$ADG_DATA_BIN" ]; then
  ADG_BIN="$ADG_DATA_BIN"
elif [ -x "$MODDIR/bin/AdGuardHome" ]; then
  ADG_BIN="$MODDIR/bin/AdGuardHome"
else
  ADG_BIN="$ADG_DATA_BIN"
fi

DAE_PID_FILE="$RUN_DIR/dae.pid"
ADG_PID_FILE="$RUN_DIR/adg.pid"
WATCHER_PID_FILE="$RUN_DIR/net_watcher.pid"

DAE_LOG="$LOG_DIR/dae.log"
ADG_LOG="$LOG_DIR/adg.log"
WATCHER_LOG="$LOG_DIR/net_watcher.log"
SERVICE_LOG="$LOG_DIR/service.log"

mkdir -p "$CONFIG_D_DIR" "$ADG_DIR" "$DATA_DIR/bin" "$ASSETS_DIR" "$LOG_DIR" "$RUN_DIR" "$BACKUP_DIR" 2>/dev/null || true

export DAE_LOCATION_ASSET="$ASSETS_DIR"
# Android stores root CA certificates outside /etc/ssl/certs; expose them for Go TLS (subscriptions/DoH/nodes)
if [ -d /apex/com.android.conscrypt/cacerts ]; then
  export SSL_CERT_DIR="/apex/com.android.conscrypt/cacerts"
elif [ -d /system/etc/security/cacerts ]; then
  export SSL_CERT_DIR="/system/etc/security/cacerts"
fi

# Defaults
AUTO_START="true"
ADG_ENABLED="false"
ADG_MODE="dae_to_adg"
ADG_DNS_PORT="5353"
ADG_WEB_PORT="3000"
ADG_BIND_ADDR="127.0.0.1"
HOTSPOT_PROXY="false"
NET_WATCHER_ENABLED="true"
WAN_INTERFACE_MODE="auto"
LAN_INTERFACE_MODE="auto"
GEODATA_AUTO_UPDATE="false"
GEODATA_SOURCE="loyalsoldier"
DAE_GEOIP_URL="https://github.com/Loyalsoldier/v2ray-rules-dat/releases/latest/download/geoip.dat"
DAE_GEOSITE_URL="https://github.com/Loyalsoldier/v2ray-rules-dat/releases/latest/download/geosite.dat"
LOG_MAX_BYTES="2097152"
BACKUP_KEEP="10"

load_module_conf() {
  if [ -f "$MODULE_CONF" ]; then
    # shellcheck disable=SC1090
    . "$MODULE_CONF"
  fi
}

save_module_conf_key() {
  key="$1"
  val="$2"
  [ -f "$MODULE_CONF" ] || cp "$MODDIR/config/module.conf" "$MODULE_CONF" 2>/dev/null || touch "$MODULE_CONF"
  safe_val="$(printf '%s' "$val" | sed 's/\\/\\\\/g; s/"/\\"/g')"
  tmp="$MODULE_CONF.tmp.$$"
  if grep -q "^${key}=" "$MODULE_CONF" 2>/dev/null; then
    awk -v k="$key" -v v="\"$safe_val\"" '
      index($0, k "=") == 1 { print k "=" v; next }
      { print }
    ' "$MODULE_CONF" > "$tmp" && mv "$tmp" "$MODULE_CONF"
  else
    cp "$MODULE_CONF" "$tmp" && printf '%s="%s"\n' "$key" "$safe_val" >> "$tmp" && mv "$tmp" "$MODULE_CONF"
  fi
}

log_msg() {
  tag="$1"
  shift
  ts="$(date '+%Y-%m-%d %H:%M:%S' 2>/dev/null || echo 'unknown')"
  line="[$ts] [$tag] $*"
  case "$tag" in
    dae)     target="$DAE_LOG" ;;
    adg)     target="$ADG_LOG" ;;
    watcher) target="$WATCHER_LOG" ;;
    *)       target="$SERVICE_LOG" ;;
  esac
  rotate_log_if_needed "$target"
  printf '%s\n' "$line" >> "$target" 2>/dev/null || true
}

rotate_log_if_needed() {
  file="$1"
  [ -f "$file" ] || return 0
  max="${LOG_MAX_BYTES:-2097152}"
  size="$(wc -c < "$file" 2>/dev/null | tr -d ' ')"
  if [ -n "$size" ] && [ "$size" -gt "$max" ] 2>/dev/null; then
    mv "$file" "${file}.old" 2>/dev/null || true
  fi
}

is_pid_running() {
  pidfile="$1"
  expected="$2"
  [ -f "$pidfile" ] || return 1
  pid="$(cat "$pidfile" 2>/dev/null | tr -d ' \r\n')"
  [ -n "$pid" ] || return 1
  if kill -0 "$pid" 2>/dev/null; then
    if [ -n "$expected" ] && [ -r "/proc/$pid/cmdline" ]; then
      if ! tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -q "$expected"; then
        rm -f "$pidfile" 2>/dev/null || true
        return 1
      fi
    fi
    return 0
  fi
  rm -f "$pidfile" 2>/dev/null || true
  return 1
}

get_pid_mem_kb() {
  pid="$1"
  if [ -r "/proc/$pid/status" ]; then
    awk '/^VmRSS:/ { print $2; exit }' "/proc/$pid/status" 2>/dev/null
  else
    echo "0"
  fi
}

get_pid_uptime_s() {
  pid="$1"
  if [ -r "/proc/$pid/stat" ] && [ -r "/proc/uptime" ]; then
    up="$(awk '{print int($1)}' /proc/uptime 2>/dev/null)"
    hz="$(getconf CLK_TCK 2>/dev/null || echo 100)"
    start="$(awk '{print $22}' "/proc/$pid/stat" 2>/dev/null)"
    if [ -n "$up" ] && [ -n "$start" ] && [ -n "$hz" ] && [ "$hz" -gt 0 ] 2>/dev/null; then
      secs=$(( up - (start / hz) ))
      [ "$secs" -lt 0 ] && secs=0
      echo "$secs"
      return
    fi
  fi
  echo "0"
}

json_escape() {
  printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/\r//g' -e ':a;N;$!ba;s/\n/\\n/g' -e 's/\t/\\t/g'
}

json_ok() {
  printf '{"code":0,"data":%s,"error":null}\n' "$1"
}

json_err() {
  msg="$(json_escape "$1")"
  printf '{"code":1,"data":null,"error":"%s"}\n' "$msg"
}

# Detect HTTP download tool
http_get() {
  url="$1"
  out="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --connect-timeout 15 --max-time 180 -o "$out" "$url"
  elif command -v wget >/dev/null 2>&1; then
    wget -q -T 30 -O "$out" "$url"
  else
    return 127
  fi
}

# Detect active WAN/LAN interfaces on Android
detect_wan_interfaces() {
  if command -v ip >/dev/null 2>&1; then
    ip -o link show up 2>/dev/null | awk -F': ' '{print $2}' | cut -d@ -f1 | \
      grep -E '^(wlan0|rmnet_data[0-9]+|ccmni[0-9]+|eth[0-9]+|usb[0-9]+)$' | tr '\n' ',' | sed 's/,$//'
  fi
}

detect_lan_interfaces() {
  if command -v ip >/dev/null 2>&1; then
    ip -o link show up 2>/dev/null | awk -F': ' '{print $2}' | cut -d@ -f1 | \
      grep -E '^(ap[0-9]+|swlan[0-9]+|wlan[1-9]|rndis[0-9]+|ncm[0-9]+)$' | tr '\n' ',' | sed 's/,$//'
  fi
}

# Detect the primary active WAN interface with a real IPv4/IPv6 default route across Android policy tables
detect_primary_wan_interface() {
  command -v ip >/dev/null 2>&1 || return 1
  ifaces="$(ip -4 route show table all 2>/dev/null | awk '/^default /{for(i=1;i<=NF;i++) if($i=="dev"){print $(i+1); break}}' | sort -u)"
  if [ -z "$ifaces" ]; then
    ifaces="$(ip -6 route show table all 2>/dev/null | awk '/^default /{for(i=1;i<=NF;i++) if($i=="dev"){print $(i+1); break}}' | sort -u)"
  fi
  # Prefer Wi-Fi / Ethernet over cellular when multiple default routes exist
  for pref in wlan0 eth0 eth1 usb0; do
    if printf '%s\n' "$ifaces" | grep -qx "$pref"; then
      echo "$pref"
      return 0
    fi
  done
  printf '%s\n' "$ifaces" | grep -E '^(wlan[0-9]+|rmnet_data[0-9]+|ccmni[0-9]+|eth[0-9]+|usb[0-9]+)$' | head -n1
}

# Keep wan_interface in 01-global.dae synced with Android's active default-route interface
sync_wan_interface_config() {
  global_file="$CONFIG_D_DIR/01-global.dae"
  [ -f "$global_file" ] || return 0
  active_wan="$(detect_primary_wan_interface)"
  [ -n "$active_wan" ] || return 0
  current_wan="$(awk '/^[[:space:]]*wan_interface:/{sub(/.*wan_interface:[[:space:]]*/, ""); gsub(/["'\'' ]/, ""); print; exit}' "$global_file" 2>/dev/null)"
  if [ "$current_wan" = "$active_wan" ]; then
    return 0
  fi
  if [ "${WAN_INTERFACE_MODE:-auto}" != "auto" ] && [ -n "$current_wan" ] && ip link show "$current_wan" >/dev/null 2>&1; then
    return 0
  fi
  tmp="$global_file.tmp.$$"
  if grep -q '^[[:space:]]*wan_interface:' "$global_file" 2>/dev/null; then
    awk -v w="$active_wan" '
      /^[[:space:]]*wan_interface:/ { print "    wan_interface: " w; next }
      { print }
    ' "$global_file" > "$tmp" && mv "$tmp" "$global_file"
  fi
  chmod 0640 "$global_file" 2>/dev/null || true
  log_msg "dae" "Synced wan_interface: ${current_wan:-none} -> ${active_wan}"
  return 0
}
