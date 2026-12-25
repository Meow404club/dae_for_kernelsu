#!/system/bin/sh
# Watch Android network changes (Wi-Fi <-> cellular / hotspot), auto-sync wan_interface,
# and keep dae / AdGuard Home alive if they exit unexpectedly.

MODDIR="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
. "$MODDIR/scripts/common.sh"

run_loop() {
  last_wan=""
  last_lan=""
  last_reload=0
  last_dae_restart=0
  last_adg_restart=0
  log_msg "watcher" "Network watcher started (pid=$$)"
  while true; do
    load_module_conf

    # 1. Self-heal dae if it was supposed to be running and died unexpectedly
    if [ -f "$RUN_DIR/dae.enabled" ] && ! is_pid_running "$DAE_PID_FILE" "dae"; then
      now="$(date +%s 2>/dev/null || echo 0)"
      if [ $(( now - last_dae_restart )) -ge 10 ] 2>/dev/null; then
        log_msg "watcher" "dae exited unexpectedly; restarting..."
        "$MODDIR/scripts/dae.service.sh" start >/dev/null 2>&1 || true
        last_dae_restart="$now"
      fi
    fi

    # 2. Self-heal AdGuard Home if enabled and died unexpectedly
    if [ "$ADG_ENABLED" = "true" ] && ! is_pid_running "$ADG_PID_FILE" "AdGuardHome"; then
      now="$(date +%s 2>/dev/null || echo 0)"
      if [ $(( now - last_adg_restart )) -ge 10 ] 2>/dev/null; then
        log_msg "watcher" "AdGuard Home exited unexpectedly; restarting..."
        "$MODDIR/scripts/adg.service.sh" start >/dev/null 2>&1 || true
        last_adg_restart="$now"
      fi
    fi

    # 3. Auto-sync wan_interface when primary default-route interface changes
    wan="$(detect_primary_wan_interface)"
    lan="$(detect_lan_interfaces)"
    if [ -n "$wan" ] && [ -n "$last_wan" ] && { [ "$wan" != "$last_wan" ] || [ "$lan" != "$last_lan" ]; }; then
      now="$(date +%s 2>/dev/null || echo 0)"
      if [ $(( now - last_reload )) -ge 5 ] 2>/dev/null; then
        log_msg "watcher" "Interface changed (${last_wan}|${last_lan} -> ${wan}|${lan}), syncing & reloading dae"
        sync_wan_interface_config
        if is_pid_running "$DAE_PID_FILE" "dae"; then
          "$MODDIR/scripts/dae.service.sh" reload >/dev/null 2>&1 || true
        fi
        last_reload="$now"
      fi
    fi
    [ -n "$wan" ] && last_wan="$wan"
    last_lan="$lan"
    sleep 5
  done
}

case "$1" in
  start)
    if is_pid_running "$WATCHER_PID_FILE" "net_watcher.sh"; then
      exit 0
    fi
    if command -v setsid >/dev/null 2>&1; then
      setsid "$0" _loop </dev/null >> "$WATCHER_LOG" 2>&1 &
    else
      nohup "$0" _loop </dev/null >> "$WATCHER_LOG" 2>&1 &
    fi
    wpid=$!
    echo "$wpid" > "$WATCHER_PID_FILE"
    echo -1000 > "/proc/$wpid/oom_score_adj" 2>/dev/null || true
    ;;
  stop)
    if is_pid_running "$WATCHER_PID_FILE" "net_watcher.sh"; then
      kill -TERM "$(cat "$WATCHER_PID_FILE")" 2>/dev/null || true
      rm -f "$WATCHER_PID_FILE"
    fi
    ;;
  _loop)
    run_loop
    ;;
  status)
    if is_pid_running "$WATCHER_PID_FILE" "net_watcher.sh"; then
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
