#!/system/bin/sh
# dae service controller: start | stop | restart | reload | suspend | resume | validate | status

MODDIR="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
. "$MODDIR/scripts/common.sh"

load_module_conf

validate_config() {
  cfg="${1:-$MAIN_CONFIG}"
  if [ ! -x "$DAE_BIN" ]; then
    echo "dae binary not found at $DAE_BIN"
    return 127
  fi
  if [ ! -f "$cfg" ]; then
    echo "config file not found at $cfg"
    return 2
  fi
  "$DAE_BIN" validate -c "$cfg" 2>&1
}

start_dae() {
  if is_pid_running "$DAE_PID_FILE" "dae"; then
    log_msg "dae" "dae is already running (pid=$(cat "$DAE_PID_FILE"))"
    return 0
  fi
  if [ ! -x "$DAE_BIN" ]; then
    log_msg "dae" "ERROR: dae binary not found at $DAE_BIN"
    echo "dae binary not found at $DAE_BIN" >&2
    return 127
  fi
  if ! val_out="$(validate_config "$MAIN_CONFIG")"; then
    log_msg "dae" "ERROR: config validation failed: $val_out"
    printf '%s\n' "$val_out" >&2
    return 1
  fi

  sync_wan_interface_config
  touch "$RUN_DIR/dae.enabled" 2>/dev/null || true
  ulimit -n 1048576 2>/dev/null || ulimit -n 65536 2>/dev/null || true
  rotate_log_if_needed "$DAE_LOG"
  log_msg "dae" "Starting dae with $MAIN_CONFIG"
  if command -v setsid >/dev/null 2>&1; then
    setsid "$DAE_BIN" run --disable-timestamp -c "$MAIN_CONFIG" </dev/null >> "$DAE_LOG" 2>&1 &
  else
    nohup "$DAE_BIN" run --disable-timestamp -c "$MAIN_CONFIG" </dev/null >> "$DAE_LOG" 2>&1 &
  fi
  pid=$!
  echo "$pid" > "$DAE_PID_FILE"
  # Protect daemon from Android LMK / OOM killer
  echo -1000 > "/proc/$pid/oom_score_adj" 2>/dev/null || true
  sleep 1
  if kill -0 "$pid" 2>/dev/null; then
    log_msg "dae" "dae started (pid=$pid)"
    return 0
  fi
  rm -f "$DAE_PID_FILE"
  log_msg "dae" "ERROR: dae exited immediately after start"
  return 1
}

stop_dae() {
  rm -f "$RUN_DIR/dae.enabled" 2>/dev/null || true
  if ! is_pid_running "$DAE_PID_FILE" "dae"; then
    pkill -x dae 2>/dev/null || true
    rm -f "$DAE_PID_FILE"
    return 0
  fi
  pid="$(cat "$DAE_PID_FILE")"
  log_msg "dae" "Stopping dae (pid=$pid)"
  kill -TERM "$pid" 2>/dev/null || true
  i=0
  while [ "$i" -lt 20 ]; do
    if ! kill -0 "$pid" 2>/dev/null; then
      break
    fi
    sleep 0.25 2>/dev/null || sleep 1
    i=$((i + 1))
  done
  if kill -0 "$pid" 2>/dev/null; then
    kill -KILL "$pid" 2>/dev/null || true
  fi
  rm -f "$DAE_PID_FILE"
  log_msg "dae" "dae stopped"
}

reload_dae() {
  sync_wan_interface_config
  if ! is_pid_running "$DAE_PID_FILE" "dae"; then
    start_dae
    return $?
  fi
  if ! val_out="$(validate_config "$MAIN_CONFIG")"; then
    log_msg "dae" "ERROR: reload validation failed: $val_out"
    printf '%s\n' "$val_out" >&2
    return 1
  fi
  log_msg "dae" "Reloading dae"
  if "$DAE_BIN" reload 2>&1 | tee -a "$DAE_LOG"; then
    return 0
  fi
  # Fallback to restart
  log_msg "dae" "Hot reload failed, falling back to restart"
  stop_dae
  start_dae
}

suspend_dae() {
  if is_pid_running "$DAE_PID_FILE" && [ -x "$DAE_BIN" ]; then
    "$DAE_BIN" suspend 2>&1 | tee -a "$DAE_LOG"
    return $?
  fi
  echo "dae is not running" >&2
  return 1
}

resume_dae() {
  if is_pid_running "$DAE_PID_FILE" && [ -x "$DAE_BIN" ]; then
    "$DAE_BIN" reload 2>&1 | tee -a "$DAE_LOG"
    return $?
  fi
  start_dae
}

status_json() {
  running="false"
  pid="null"
  mem="0"
  uptime="0"
  if is_pid_running "$DAE_PID_FILE"; then
    running="true"
    p="$(cat "$DAE_PID_FILE")"
    pid="$p"
    mem="$(get_pid_mem_kb "$p")"
    uptime="$(get_pid_uptime_s "$p")"
    [ -z "$mem" ] && mem="0"
    [ -z "$uptime" ] && uptime="0"
  fi
  bin_ok="false"
  ver=""
  if [ -x "$DAE_BIN" ]; then
    bin_ok="true"
    ver_cache="$RUN_DIR/dae.version"
    if [ ! -f "$ver_cache" ] || [ "$DAE_BIN" -nt "$ver_cache" ]; then
      "$DAE_BIN" --version 2>/dev/null | head -n1 > "$ver_cache" 2>/dev/null || true
    fi
    ver="$(cat "$ver_cache" 2>/dev/null)"
  fi
  printf '{"running":%s,"pid":%s,"mem_kb":%s,"uptime_s":%s,"bin_ok":%s,"version":"%s"}\n' \
    "$running" "$pid" "$mem" "$uptime" "$bin_ok" "$(json_escape "$ver")"
}

case "$1" in
  start)    start_dae ;;
  stop)     stop_dae ;;
  restart)  stop_dae; start_dae ;;
  reload)   reload_dae ;;
  suspend)  suspend_dae ;;
  resume)   resume_dae ;;
  validate) validate_config "$2" ;;
  status)   status_json ;;
  *)
    echo "Usage: $0 {start|stop|restart|reload|suspend|resume|validate [file]|status}" >&2
    exit 1
    ;;
esac
