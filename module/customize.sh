#!/system/bin/sh
SKIPUNZIP=0

DATA_DIR="/data/adb/dae"
MODPATH="${MODPATH:-$(pwd)}"

ui_print "======================================"
ui_print "        dae for KernelSU              "
ui_print "======================================"

# Check architecture
case "$ARCH" in
  arm64) ui_print "- Architecture: arm64-v8a" ;;
  x64)   ui_print "- Architecture: x86_64" ;;
  *)
    ui_print "! Unsupported architecture: $ARCH"
    abort "! dae for KernelSU only supports arm64 and x86_64."
    ;;
esac

# Check root manager hint
if [ "$KSU" = "true" ]; then
  ui_print "- Environment: KernelSU (ver=$KSU_VER)"
elif [ "$APATCH" = "true" ]; then
  ui_print "- Environment: APatch (ver=$APATCH_VER)"
else
  ui_print "! Warning: Running outside KernelSU; WebUI requires KernelSU/APatch/WebUI-X."
fi

# Kernel version check (>= 5.17 recommended for dae)
KVER="$(uname -r)"
KMAJ="$(echo "$KVER" | cut -d. -f1)"
KMIN="$(echo "$KVER" | cut -d. -f2)"
ui_print "- Kernel: $KVER"
if [ "$KMAJ" -lt 5 ] || { [ "$KMAJ" -eq 5 ] && [ "$KMIN" -lt 17 ]; }; then
  ui_print "! Warning: dae officially requires Linux kernel >= 5.17 (got $KVER)."
  ui_print "! Installation will continue, but eBPF loading may fail without backports."
fi

# Check BTF
if [ -f /sys/kernel/btf/vmlinux ]; then
  ui_print "- BTF: /sys/kernel/btf/vmlinux present"
else
  ui_print "! Warning: /sys/kernel/btf/vmlinux not found (CONFIG_DEBUG_INFO_BTF=y required)."
fi

# Create persistent runtime directories
mkdir -p "$DATA_DIR/config/config.d" \
         "$DATA_DIR/adg" \
         "$DATA_DIR/assets" \
         "$DATA_DIR/logs" \
         "$DATA_DIR/run" \
         "$DATA_DIR/backups"

# Copy default configs without overwriting existing user configs
if [ ! -f "$DATA_DIR/module.conf" ]; then
  cp "$MODPATH/config/module.conf" "$DATA_DIR/module.conf"
  ui_print "- Installed default module.conf"
else
  ui_print "- Preserved existing module.conf"
fi

if [ ! -f "$DATA_DIR/config/config.dae" ]; then
  cp "$MODPATH/config/dae/config.dae" "$DATA_DIR/config/config.dae"
  ui_print "- Installed default config.dae"
else
  ui_print "- Preserved existing config.dae"
fi

for f in "$MODPATH"/config/dae/config.d/*.dae; do
  [ -f "$f" ] || continue
  base="$(basename "$f")"
  if [ ! -f "$DATA_DIR/config/config.d/$base" ]; then
    cp "$f" "$DATA_DIR/config/config.d/$base"
    ui_print "- Installed default config.d/$base"
  else
    ui_print "- Preserved existing config.d/$base"
  fi
done

if [ ! -f "$DATA_DIR/adg/AdGuardHome.yaml" ]; then
  cp "$MODPATH/config/adg/AdGuardHome.yaml" "$DATA_DIR/adg/AdGuardHome.yaml"
  ui_print "- Installed default AdGuardHome.yaml"
else
  ui_print "- Preserved existing AdGuardHome.yaml"
fi

# Set executable permissions
set_perm_recursive "$MODPATH/scripts" 0 0 0755 0755
if [ -d "$MODPATH/bin" ]; then
  set_perm_recursive "$MODPATH/bin" 0 0 0755 0755
fi
for shf in "$MODPATH/post-fs-data.sh" "$MODPATH/service.sh" "$MODPATH/action.sh" "$MODPATH/uninstall.sh"; do
  [ -f "$shf" ] && set_perm "$shf" 0 0 0755
done

# Restrict dae config permissions as required by dae
chmod 0640 "$DATA_DIR/config/config.dae" 2>/dev/null || true
chmod 0640 "$DATA_DIR/config/config.d/"*.dae 2>/dev/null || true

# Check binaries
if [ -x "$MODPATH/bin/dae" ]; then
  ui_print "- Binary: dae found"
else
  ui_print "! Notice: bin/dae not bundled. Place arm64 dae binary in $MODPATH/bin/dae or update via WebUI."
fi
if [ -x "$MODPATH/bin/AdGuardHome" ]; then
  ui_print "- Binary: AdGuardHome found"
else
  ui_print "- Notice: AdGuardHome not bundled (optional; can download in WebUI)."
fi

ui_print "- Installation complete! Data directory: $DATA_DIR"
