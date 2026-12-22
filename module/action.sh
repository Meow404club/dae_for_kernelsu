#!/system/bin/sh
# KernelSU Manager Action button: quick toggle dae service

MODDIR="${0%/*}"
. "$MODDIR/scripts/common.sh"

load_module_conf

echo "=== dae for KernelSU ==="

if is_pid_running "$DAE_PID_FILE"; then
  echo "dae is currently running. Stopping..."
  "$MODDIR/scripts/dae.service.sh" stop
  "$MODDIR/scripts/net_watcher.sh" stop >/dev/null 2>&1 || true
  echo "dae stopped."
else
  if [ "$ADG_ENABLED" = "true" ] && ! is_pid_running "$ADG_PID_FILE"; then
    echo "Starting AdGuard Home..."
    "$MODDIR/scripts/adg.service.sh" start || echo "Warning: AdGuard Home failed to start."
  fi
  echo "Starting dae..."
  if "$MODDIR/scripts/dae.service.sh" start; then
    [ "$NET_WATCHER_ENABLED" = "true" ] && "$MODDIR/scripts/net_watcher.sh" start >/dev/null 2>&1 || true
    echo "dae started successfully."
  else
    echo "Failed to start dae. Check $DAE_LOG"
  fi
fi

echo "ADG Enabled: $ADG_ENABLED | ADG Running: $(is_pid_running "$ADG_PID_FILE" && echo yes || echo no)"
