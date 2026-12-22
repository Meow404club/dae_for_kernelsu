#!/system/bin/sh
# Watch Android network changes (Wi-Fi <-> cellular / hotspot) and reload dae with debounce

MODDIR="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
. "$MODDIR/scripts/common.sh"

run_loop() {
  last_sig=""
  last_reload=0
  log_msg "watcher" "Network watcher started"
  while true; do
    wan="$(detect_wan_interfaces)"
    lan="$(detect_lan_interfaces)"
    sig="${wan}|${lan}"
    if [ -n "$last_sig" ] && [ "$sig" != "$last_sig" ]; then
      now="$(date +%s 2>/dev/null || echo 0)"
      diff=$(( now - last_reload ))
      if [ "$diff" -ge 5 ] 2>/dev/null; then
        log_msg "watcher" "Interface changed ($last_sig -> $sig), reloading dae"
        if is_pid_running "$DAE_PID_FILE"; then
          "$MODDIR/scripts/dae.service.sh" reload >/dev/null 2>&1 || true
        fi
        last_reload="$now"
      fi
    fi
    last_sig="$sig"
    sleep 5
  done
}

case "$1" in
  start)
    if is_pid_running "$WATCHER_PID_FILE"; then
      exit 0
    fi
    nohup "$0" _loop >> "$WATCHER_LOG" 2>&1 &
    echo $! > "$WATCHER_PID_FILE"
    ;;
  stop)
    if is_pid_running "$WATCHER_PID_FILE"; then
      kill -TERM "$(cat "$WATCHER_PID_FILE")" 2>/dev/null || true
      rm -f "$WATCHER_PID_FILE"
    fi
    ;;
  _loop)
    run_loop
    ;;
  status)
    if is_pid_running "$WATCHER_PID_FILE"; then
      echo '{"running":true}'
    else
      echo '{"running":false}'
    fi
    ;;
  *)
    echo "Usage: $0 {start|stop|status}" >&2
    exit 1
    ;;
esac
