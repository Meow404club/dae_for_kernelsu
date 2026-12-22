#!/system/bin/sh
# Late boot service hook: wait for boot_completed and start dae / ADG / net_watcher

MODDIR="${0%/*}"
. "$MODDIR/scripts/common.sh"

# Wait for Android boot completion
until [ "$(getprop sys.boot_completed)" = "1" ]; do
  sleep 2
done

# Wait until /data is unlocked and accessible
until [ -d "$DATA_DIR" ]; do
  sleep 2
done

load_module_conf

# Raise file descriptor limit for transparent proxy & DNS
ulimit -n 1048576 2>/dev/null || true

# Log boot event
log_msg "service" "Boot completed. AUTO_START=$AUTO_START ADG_ENABLED=$ADG_ENABLED NET_WATCHER_ENABLED=$NET_WATCHER_ENABLED"

# Enable IP forwarding if hotspot proxy is enabled
if [ "$HOTSPOT_PROXY" = "true" ]; then
  sysctl -w net.ipv4.ip_forward=1 >/dev/null 2>&1 || true
  sysctl -w net.ipv6.conf.all.forwarding=1 >/dev/null 2>&1 || true
fi

if [ "$AUTO_START" = "true" ]; then
  # Start AdGuard Home first if enabled so dae DNS upstream is ready immediately
  if [ "$ADG_ENABLED" = "true" ]; then
    "$MODDIR/scripts/adg.service.sh" start >> "$SERVICE_LOG" 2>&1 || true
  fi

  "$MODDIR/scripts/dae.service.sh" start >> "$SERVICE_LOG" 2>&1 || true

  if [ "$NET_WATCHER_ENABLED" = "true" ]; then
    "$MODDIR/scripts/net_watcher.sh" start >> "$SERVICE_LOG" 2>&1 || true
  fi
else
  log_msg "service" "AUTO_START is false; skipping automatic startup."
fi
