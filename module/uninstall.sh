#!/system/bin/sh
# Clean up processes and temporary runtime files on module uninstall.
# User configs in /data/adb/dae/ are preserved unless /data/adb/dae/.purge_on_uninstall exists.

MODDIR="${0%/*}"
DATA_DIR="/data/adb/dae"

if [ -x "$MODDIR/scripts/net_watcher.sh" ]; then
  "$MODDIR/scripts/net_watcher.sh" stop >/dev/null 2>&1 || true
fi
if [ -x "$MODDIR/scripts/dae.service.sh" ]; then
  "$MODDIR/scripts/dae.service.sh" stop >/dev/null 2>&1 || true
fi
if [ -x "$MODDIR/scripts/adg.service.sh" ]; then
  "$MODDIR/scripts/adg.service.sh" stop >/dev/null 2>&1 || true
fi

rm -rf "$DATA_DIR/run"

if [ -f "$DATA_DIR/.purge_on_uninstall" ]; then
  rm -rf "$DATA_DIR"
fi
