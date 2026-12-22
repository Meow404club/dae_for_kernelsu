#!/system/bin/sh
# Kernel, eBPF, BTF, cgroupv2, and Android Private DNS diagnostics (JSON output)

MODDIR="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
. "$MODDIR/scripts/common.sh"

KVER="$(uname -r 2>/dev/null || echo 'unknown')"
ARCH="$(uname -m 2>/dev/null || echo 'unknown')"
KMAJ="$(echo "$KVER" | cut -d. -f1)"
KMIN="$(echo "$KVER" | cut -d. -f2)"

KVER_OK="false"
if [ "$KMAJ" -gt 5 ] 2>/dev/null || { [ "$KMAJ" -eq 5 ] && [ "$KMIN" -ge 17 ]; } 2>/dev/null; then
  KVER_OK="true"
fi

BTF_OK="false"
[ -f /sys/kernel/btf/vmlinux ] && BTF_OK="true"

BPFFS_OK="false"
grep -q " /sys/fs/bpf bpf " /proc/mounts 2>/dev/null && BPFFS_OK="true"

CGROUPV2_OK="false"
if grep -q "cgroup2" /proc/mounts 2>/dev/null; then
  CGROUPV2_OK="true"
fi

PRIVATE_DNS_MODE="unknown"
PRIVATE_DNS_SPECIFIER=""
if command -v settings >/dev/null 2>&1; then
  PRIVATE_DNS_MODE="$(settings get global private_dns_mode 2>/dev/null || echo 'off')"
  PRIVATE_DNS_SPECIFIER="$(settings get global private_dns_specifier 2>/dev/null || echo '')"
fi

# Inspect /proc/config.gz if available
CONFIG_READABLE="false"
CONFIG_ITEMS="[]"
if [ -r /proc/config.gz ] && command -v zcat >/dev/null 2>&1; then
  CONFIG_READABLE="true"
  CFG_FILTERED="$(zcat /proc/config.gz 2>/dev/null | grep -E '^CONFIG_(BPF|BPF_SYSCALL|BPF_JIT|CGROUPS|KPROBES|NET_INGRESS|NET_EGRESS|NET_SCH_INGRESS|NET_CLS_BPF|NET_CLS_ACT|BPF_STREAM_PARSER|DEBUG_INFO_BTF|KPROBE_EVENTS|BPF_EVENTS)=')"
  first="true"
  CONFIG_ITEMS="["
  for opt in \
    CONFIG_BPF \
    CONFIG_BPF_SYSCALL \
    CONFIG_BPF_JIT \
    CONFIG_CGROUPS \
    CONFIG_KPROBES \
    CONFIG_NET_INGRESS \
    CONFIG_NET_EGRESS \
    CONFIG_NET_SCH_INGRESS \
    CONFIG_NET_CLS_BPF \
    CONFIG_NET_CLS_ACT \
    CONFIG_BPF_STREAM_PARSER \
    CONFIG_DEBUG_INFO_BTF \
    CONFIG_KPROBE_EVENTS \
    CONFIG_BPF_EVENTS; do
    val="$(printf '%s\n' "$CFG_FILTERED" | grep "^${opt}=" | head -n1 | cut -d= -f2)"
    ok="false"
    if [ "$val" = "y" ] || [ "$val" = "m" ]; then
      ok="true"
    fi
    [ -z "$val" ] && val="missing"
    if [ "$first" = "true" ]; then
      first="false"
    else
      CONFIG_ITEMS="${CONFIG_ITEMS},"
    fi
    CONFIG_ITEMS="${CONFIG_ITEMS}{\"name\":\"${opt}\",\"value\":\"$(json_escape "$val")\",\"ok\":${ok}}"
  done
  CONFIG_ITEMS="${CONFIG_ITEMS}]"
fi

DAE_VER=""
DAE_BIN_OK="false"
if [ -x "$DAE_BIN" ]; then
  DAE_BIN_OK="true"
  DAE_VER="$("$DAE_BIN" --version 2>/dev/null | head -n1)"
fi

ADG_VER=""
ADG_BIN_OK="false"
if [ -x "$ADG_BIN" ]; then
  ADG_BIN_OK="true"
  ADG_VER="$("$ADG_BIN" --version 2>/dev/null | head -n1)"
fi

GEOIP_OK="false"
GEOSITE_OK="false"
[ -f "$ASSETS_DIR/geoip.dat" ] && GEOIP_OK="true"
[ -f "$ASSETS_DIR/geosite.dat" ] && GEOSITE_OK="true"

json_ok "{\"kernel_version\":\"$(json_escape "$KVER")\",\"arch\":\"$(json_escape "$ARCH")\",\"kernel_ok\":${KVER_OK},\"btf_ok\":${BTF_OK},\"bpffs_ok\":${BPFFS_OK},\"cgroupv2_ok\":${CGROUPV2_OK},\"private_dns_mode\":\"$(json_escape "$PRIVATE_DNS_MODE")\",\"private_dns_specifier\":\"$(json_escape "$PRIVATE_DNS_SPECIFIER")\",\"config_readable\":${CONFIG_READABLE},\"kernel_configs\":${CONFIG_ITEMS},\"dae_bin_ok\":${DAE_BIN_OK},\"dae_version\":\"$(json_escape "$DAE_VER")\",\"adg_bin_ok\":${ADG_BIN_OK},\"adg_version\":\"$(json_escape "$ADG_VER")\",\"geoip_ok\":${GEOIP_OK},\"geosite_ok\":${GEOSITE_OK}}"
