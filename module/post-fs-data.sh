#!/system/bin/sh
# Early boot hook: ensure bpffs is mounted for eBPF maps and programs

MODDIR="${0%/*}"
DATA_DIR="/data/adb/dae"

mkdir -p "$DATA_DIR/logs" "$DATA_DIR/run"

# Always clear stale PID files from previous boot to prevent PID-reuse false positives
rm -f "$DATA_DIR/run/"*.pid 2>/dev/null || true

if [ -d /sys/fs/bpf ]; then
  if ! grep -q " /sys/fs/bpf bpf " /proc/mounts 2>/dev/null; then
    mount -t bpf bpf /sys/fs/bpf 2>/dev/null || true
  fi
fi
