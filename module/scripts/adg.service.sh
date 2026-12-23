#!/system/bin/sh
# AdGuard Home service controller & dae DNS linkage helper

MODDIR="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
. "$MODDIR/scripts/common.sh"

load_module_conf

DNS_FILE="$CONFIG_D_DIR/05-dns.dae"
ROUTING_FILE="$CONFIG_D_DIR/06-routing.dae"
DNS_BAK_NO_ADG="$DATA_DIR/backups/05-dns.pre-adg.dae"

detect_adg_arch() {
  m="$(uname -m 2>/dev/null || echo '')"
  case "$m" in
    aarch64|arm64) echo "arm64" ;;
    x86_64|amd64)  echo "amd64" ;;
    armv7*|armhf)  echo "armv7" ;;
    *)             echo "" ;;
  esac
}

install_latest_adg() {
  arch="$(detect_adg_arch)"
  if [ -z "$arch" ]; then
    log_msg "adg" "ERROR: Unsupported architecture for AdGuard Home: $(uname -m)"
    echo "Unsupported architecture: $(uname -m)" >&2
    return 1
  fi

  # Prefer GitHub latest release API; fallback to static.adguard.com release URL
  api_tmp="$RUN_DIR/adg_release.json"
  tag=""
  dl_url="https://static.adguard.com/adguardhome/release/AdGuardHome_linux_${arch}.tar.gz"
  if http_get "https://api.github.com/repos/AdguardTeam/AdGuardHome/releases/latest" "$api_tmp" 2>/dev/null; then
    tag="$(grep -o '"tag_name"[[:space:]]*:[[:space:]]*"[^"]*"' "$api_tmp" | head -n1 | sed 's/.*"\([^"]*\)"/\1/')"
    if [ -n "$tag" ]; then
      dl_url="https://github.com/AdguardTeam/AdGuardHome/releases/download/${tag}/AdGuardHome_linux_${arch}.tar.gz"
    fi
    rm -f "$api_tmp"
  fi

  tar_tmp="$RUN_DIR/adg_latest.tar.gz"
  ext_dir="$RUN_DIR/adg_extract_$$"
  rm -rf "$tar_tmp" "$ext_dir"
  mkdir -p "$ext_dir" "$DATA_DIR/bin"

  log_msg "adg" "Downloading latest AdGuard Home (${tag:-latest}, linux_${arch}) from $dl_url"
  if ! http_get "$dl_url" "$tar_tmp"; then
    # Fallback to static.adguard.com if GitHub download fails
    fallback_url="https://static.adguard.com/adguardhome/release/AdGuardHome_linux_${arch}.tar.gz"
    if [ "$dl_url" != "$fallback_url" ] && http_get "$fallback_url" "$tar_tmp"; then
      log_msg "adg" "Fallback download succeeded from $fallback_url"
    else
      rm -rf "$tar_tmp" "$ext_dir"
      log_msg "adg" "ERROR: Failed to download AdGuard Home"
      echo "Failed to download AdGuard Home from $dl_url" >&2
      return 1
    fi
  fi

  if ! tar -xzf "$tar_tmp" -C "$ext_dir" 2>/dev/null || [ ! -f "$ext_dir/AdGuardHome/AdGuardHome" ]; then
    rm -rf "$tar_tmp" "$ext_dir"
    log_msg "adg" "ERROR: Failed to extract AdGuard Home archive"
    echo "Failed to extract AdGuard Home archive" >&2
    return 1
  fi

  was_running="false"
  if is_pid_running "$ADG_PID_FILE"; then
    was_running="true"
    stop_adg
  fi

  mv "$ext_dir/AdGuardHome/AdGuardHome" "$ADG_DATA_BIN.tmp"
  chmod 0755 "$ADG_DATA_BIN.tmp"
  mv "$ADG_DATA_BIN.tmp" "$ADG_DATA_BIN"
  ADG_BIN="$ADG_DATA_BIN"
  rm -rf "$tar_tmp" "$ext_dir"

  new_ver="$("$ADG_BIN" --version 2>/dev/null | head -n1)"
  log_msg "adg" "Installed AdGuard Home: $new_ver"
  echo "Installed AdGuard Home: ${new_ver:-$tag}"

  if [ "$was_running" = "true" ]; then
    start_adg
  fi
  return 0
}

start_adg() {
  if is_pid_running "$ADG_PID_FILE" "AdGuardHome"; then
    log_msg "adg" "AdGuard Home already running (pid=$(cat "$ADG_PID_FILE"))"
    return 0
  fi
  if [ ! -x "$ADG_BIN" ]; then
    log_msg "adg" "AdGuardHome binary not found; downloading latest release..."
    install_latest_adg || return $?
  fi
  if [ ! -f "$ADG_CONFIG" ]; then
    cp "$MODDIR/config/adg/AdGuardHome.yaml" "$ADG_CONFIG" 2>/dev/null || true
  fi
  ulimit -n 1048576 2>/dev/null || ulimit -n 65536 2>/dev/null || true
  rotate_log_if_needed "$ADG_LOG"
  log_msg "adg" "Starting AdGuard Home (web=${ADG_BIND_ADDR}:${ADG_WEB_PORT}, dns=${ADG_BIND_ADDR}:${ADG_DNS_PORT})"
  if command -v setsid >/dev/null 2>&1; then
    setsid "$ADG_BIN" -c "$ADG_CONFIG" -w "$ADG_DIR" --no-check-update </dev/null >> "$ADG_LOG" 2>&1 &
  else
    nohup "$ADG_BIN" -c "$ADG_CONFIG" -w "$ADG_DIR" --no-check-update </dev/null >> "$ADG_LOG" 2>&1 &
  fi
  pid=$!
  echo "$pid" > "$ADG_PID_FILE"
  echo -1000 > "/proc/$pid/oom_score_adj" 2>/dev/null || true
  sleep 1
  if kill -0 "$pid" 2>/dev/null; then
    # Wait briefly until ADG HTTP/DNS finishes loading filters before dae switches DNS to it
    if command -v curl >/dev/null 2>&1; then
      w=0
      while [ "$w" -lt 10 ]; do
        if curl -sS --max-time 1 "http://${ADG_BIND_ADDR}:${ADG_WEB_PORT}/control/status" >/dev/null 2>&1; then
          break
        fi
        sleep 0.5 2>/dev/null || sleep 1
        w=$((w + 1))
      done
    fi
    log_msg "adg" "AdGuard Home started (pid=$pid)"
    return 0
  fi
  rm -f "$ADG_PID_FILE"
  log_msg "adg" "ERROR: AdGuard Home exited immediately"
  return 1
}

stop_adg() {
  if ! is_pid_running "$ADG_PID_FILE"; then
    pkill -x AdGuardHome 2>/dev/null || true
    rm -f "$ADG_PID_FILE"
    return 0
  fi
  pid="$(cat "$ADG_PID_FILE")"
  log_msg "adg" "Stopping AdGuard Home (pid=$pid)"
  kill -TERM "$pid" 2>/dev/null || true
  i=0
  while [ "$i" -lt 15 ]; do
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.25 2>/dev/null || sleep 1
    i=$((i + 1))
  done
  kill -0 "$pid" 2>/dev/null && kill -KILL "$pid" 2>/dev/null || true
  rm -f "$ADG_PID_FILE"
  log_msg "adg" "AdGuard Home stopped"
}

# Inject or remove anti-loop rule in 06-routing.dae and link/unlink 05-dns.dae
apply_dae_adg_linkage() {
  enabled="$1"
  mode="${2:-$ADG_MODE}"
  port="${ADG_DNS_PORT:-5353}"
  addr="${ADG_BIND_ADDR:-127.0.0.1}"

  if [ "$enabled" = "true" ] && [ "$mode" = "dae_to_adg" ]; then
    # Backup non-ADG DNS config if not already backed up
    if [ -f "$DNS_FILE" ] && ! grep -q "managed-by-adg-linkage" "$DNS_FILE" 2>/dev/null; then
      cp "$DNS_FILE" "$DNS_BAK_NO_ADG" 2>/dev/null || true
    fi
    cat > "$DNS_FILE" <<EOF
# managed-by-adg-linkage: dae intercepts DNS and forwards to local AdGuard Home
dns {
    upstream {
        adg: 'udp://${addr}:${port}'
        alidns: 'udp://223.5.5.5:53'
    }
    routing {
        request {
            fallback: adg
        }
        response {
            fallback: accept
        }
    }
}
EOF
    # Ensure anti-loop rule at top of routing block
    if [ -f "$ROUTING_FILE" ] && ! grep -q "pname(AdGuardHome)" "$ROUTING_FILE" 2>/dev/null; then
      tmp="$ROUTING_FILE.tmp.$$"
      awk '
        { print }
        /^routing[[:space:]]*\{/ && !done {
          print "    pname(AdGuardHome) -> must_direct # adg-anti-loop"
          done = 1
        }
      ' "$ROUTING_FILE" > "$tmp" && mv "$tmp" "$ROUTING_FILE"
    fi
  elif [ "$enabled" = "false" ]; then
    # Remove anti-loop rule
    if [ -f "$ROUTING_FILE" ] && grep -q "# adg-anti-loop" "$ROUTING_FILE" 2>/dev/null; then
      tmp="$ROUTING_FILE.tmp.$$"
      grep -v "# adg-anti-loop" "$ROUTING_FILE" > "$tmp" && mv "$tmp" "$ROUTING_FILE"
    fi
    # Restore previous DNS config if available
    if [ -f "$DNS_BAK_NO_ADG" ]; then
      cp "$DNS_BAK_NO_ADG" "$DNS_FILE"
    fi
  fi
  chmod 0640 "$DNS_FILE" "$ROUTING_FILE" 2>/dev/null || true
}

toggle_adg() {
  target="$1"
  mode="${2:-$ADG_MODE}"
  if [ "$target" != "true" ] && [ "$target" != "false" ]; then
    echo "Usage: $0 toggle {true|false} [mode]" >&2
    return 1
  fi
  save_module_conf_key "ADG_ENABLED" "$target"
  save_module_conf_key "ADG_MODE" "$mode"
  ADG_ENABLED="$target"
  ADG_MODE="$mode"

  if [ "$target" = "true" ]; then
    start_adg || return $?
    apply_dae_adg_linkage "true" "$mode"
  else
    apply_dae_adg_linkage "false" "$mode"
    stop_adg
  fi

  if is_pid_running "$DAE_PID_FILE"; then
    rel_out="$("$MODDIR/scripts/dae.service.sh" reload 2>&1 || true)"
    if printf '%s' "$rel_out" | grep -qi "already in progress"; then
      sleep 2
      "$MODDIR/scripts/dae.service.sh" reload >/dev/null 2>&1 || true
    fi
  fi
}

adg_api() {
  method="$1"
  endpoint="$2"
  body="$3"
  url="http://${ADG_BIND_ADDR}:${ADG_WEB_PORT}${endpoint}"
  if command -v curl >/dev/null 2>&1; then
    if [ -n "$body" ]; then
      curl -sS --connect-timeout 5 --max-time 15 -X "$method" \
        -H "Content-Type: application/json" -d "$body" "$url"
    else
      curl -sS --connect-timeout 5 --max-time 15 -X "$method" "$url"
    fi
  else
    echo '{"error":"curl not found"}' >&2
    return 127
  fi
}

status_json() {
  running="false"
  pid="null"
  mem="0"
  uptime="0"
  if is_pid_running "$ADG_PID_FILE"; then
    running="true"
    p="$(cat "$ADG_PID_FILE")"
    pid="$p"
    mem="$(get_pid_mem_kb "$p")"
    uptime="$(get_pid_uptime_s "$p")"
    [ -z "$mem" ] && mem="0"
    [ -z "$uptime" ] && uptime="0"
  fi
  bin_ok="false"
  ver=""
  if [ -x "$ADG_BIN" ]; then
    bin_ok="true"
    ver_cache="$RUN_DIR/adg.version"
    if [ ! -f "$ver_cache" ] || [ "$ADG_BIN" -nt "$ver_cache" ]; then
      "$ADG_BIN" --version 2>/dev/null | head -n1 > "$ver_cache" 2>/dev/null || true
    fi
    ver="$(cat "$ver_cache" 2>/dev/null)"
  fi
  printf '{"enabled":%s,"mode":"%s","running":%s,"pid":%s,"mem_kb":%s,"uptime_s":%s,"bin_ok":%s,"version":"%s","bind_addr":"%s","dns_port":%s,"web_port":%s}\n' \
    "$ADG_ENABLED" "$ADG_MODE" "$running" "$pid" "$mem" "$uptime" "$bin_ok" \
    "$(json_escape "$ver")" "$ADG_BIND_ADDR" "$ADG_DNS_PORT" "$ADG_WEB_PORT"
}

case "$1" in
  start)          start_adg ;;
  stop)           stop_adg ;;
  restart)        stop_adg; start_adg ;;
  install|update) install_latest_adg ;;
  toggle)         toggle_adg "$2" "$3" ;;
  api)            adg_api "$2" "$3" "$4" ;;
  status)         status_json ;;
  *)
    echo "Usage: $0 {start|stop|restart|install|update|toggle <true|false> [mode]|api <METHOD> <PATH> [BODY]|status}" >&2
    exit 1
    ;;
esac
