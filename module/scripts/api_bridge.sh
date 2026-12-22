#!/system/bin/sh
# Unified WebUI API bridge invoked by KernelSU `exec` / `spawn`
# Always outputs JSON: {"code":0,"data":...,"error":null}

MODDIR="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
. "$MODDIR/scripts/common.sh"

load_module_conf

cmd="$1"
shift 2>/dev/null || true

case "$cmd" in
  overview)
    dae_st="$("$MODDIR/scripts/dae.service.sh" status)"
    adg_st="$("$MODDIR/scripts/adg.service.sh" status)"
    watcher_st="$("$MODDIR/scripts/net_watcher.sh" status)"
    wan="$(detect_wan_interfaces)"
    lan="$(detect_lan_interfaces)"
    kver="$(uname -r 2>/dev/null || echo 'unknown')"
    btf="false"
    [ -f /sys/kernel/btf/vmlinux ] && btf="true"
    private_dns="unknown"
    pdns_cache="$RUN_DIR/private_dns.cache"
    now_s="$(date +%s 2>/dev/null || echo 0)"
    need_pdns="true"
    if [ -f "$pdns_cache" ]; then
      mtime="$(stat -c %Y "$pdns_cache" 2>/dev/null || echo 0)"
      if [ $((now_s - mtime)) -lt 60 ] 2>/dev/null; then
        need_pdns="false"
      fi
    fi
    if [ "$need_pdns" = "true" ] && command -v settings >/dev/null 2>&1; then
      settings get global private_dns_mode 2>/dev/null > "$pdns_cache" || echo "off" > "$pdns_cache"
    fi
    [ -f "$pdns_cache" ] && private_dns="$(cat "$pdns_cache" 2>/dev/null | tr -d '\r\n')"
    json_ok "{\"dae\":${dae_st},\"adg\":${adg_st},\"watcher\":${watcher_st},\"wan\":\"$(json_escape "$wan")\",\"lan\":\"$(json_escape "$lan")\",\"kernel\":\"$(json_escape "$kver")\",\"btf\":${btf},\"private_dns\":\"$(json_escape "$private_dns")\",\"auto_start\":${AUTO_START},\"hotspot_proxy\":${HOTSPOT_PROXY},\"net_watcher_enabled\":${NET_WATCHER_ENABLED}}"
    ;;

  env_check)
    "$MODDIR/scripts/env_check.sh"
    ;;

  interfaces)
    wan="$(detect_wan_interfaces)"
    lan="$(detect_lan_interfaces)"
    all=""
    if command -v ip >/dev/null 2>&1; then
      all="$(ip -o link show 2>/dev/null | awk -F': ' '{print $2}' | cut -d@ -f1 | tr '\n' ',' | sed 's/,$//')"
    fi
    json_ok "{\"wan\":\"$(json_escape "$wan")\",\"lan\":\"$(json_escape "$lan")\",\"all\":\"$(json_escape "$all")\"}"
    ;;

  get_module_conf)
    json_ok "{\"AUTO_START\":${AUTO_START},\"ADG_ENABLED\":${ADG_ENABLED},\"ADG_MODE\":\"$(json_escape "$ADG_MODE")\",\"ADG_DNS_PORT\":${ADG_DNS_PORT},\"ADG_WEB_PORT\":${ADG_WEB_PORT},\"ADG_BIND_ADDR\":\"$(json_escape "$ADG_BIND_ADDR")\",\"HOTSPOT_PROXY\":${HOTSPOT_PROXY},\"NET_WATCHER_ENABLED\":${NET_WATCHER_ENABLED},\"WAN_INTERFACE_MODE\":\"$(json_escape "$WAN_INTERFACE_MODE")\",\"LAN_INTERFACE_MODE\":\"$(json_escape "$LAN_INTERFACE_MODE")\",\"GEODATA_AUTO_UPDATE\":${GEODATA_AUTO_UPDATE},\"GEODATA_SOURCE\":\"$(json_escape "$GEODATA_SOURCE")\",\"DAE_GEOIP_URL\":\"$(json_escape "$DAE_GEOIP_URL")\",\"DAE_GEOSITE_URL\":\"$(json_escape "$DAE_GEOSITE_URL")\"}"
    ;;

  set_module_conf)
    key="$1"
    val="$2"
    case "$key" in
      AUTO_START|ADG_ENABLED|ADG_MODE|ADG_DNS_PORT|ADG_WEB_PORT|ADG_BIND_ADDR|HOTSPOT_PROXY|NET_WATCHER_ENABLED|WAN_INTERFACE_MODE|LAN_INTERFACE_MODE|GEODATA_AUTO_UPDATE|GEODATA_SOURCE|DAE_GEOIP_URL|DAE_GEOSITE_URL)
        save_module_conf_key "$key" "$val"
        if [ "$key" = "HOTSPOT_PROXY" ]; then
          if [ "$val" = "true" ]; then
            sysctl -w net.ipv4.ip_forward=1 >/dev/null 2>&1 || true
            sysctl -w net.ipv6.conf.all.forwarding=1 >/dev/null 2>&1 || true
          fi
        elif [ "$key" = "NET_WATCHER_ENABLED" ]; then
          if [ "$val" = "true" ]; then
            "$MODDIR/scripts/net_watcher.sh" start >/dev/null 2>&1 || true
          else
            "$MODDIR/scripts/net_watcher.sh" stop >/dev/null 2>&1 || true
          fi
        fi
        json_ok "{\"updated\":\"$key\",\"value\":\"$(json_escape "$val")\"}"
        ;;
      *)
        json_err "Disallowed config key: $key"
        exit 1
        ;;
    esac
    ;;

  dae_action)
    act="$1"
    case "$act" in
      start|stop|restart|reload|suspend|resume|validate)
        if out="$("$MODDIR/scripts/dae.service.sh" "$act" "$2" 2>&1)"; then
          json_ok "{\"action\":\"$act\",\"output\":\"$(json_escape "$out")\"}"
        else
          json_err "$out"
          exit 1
        fi
        ;;
      *)
        json_err "Unknown dae action: $act"
        exit 1
        ;;
    esac
    ;;

  adg_action)
    act="$1"
    case "$act" in
      start|stop|restart|install|update)
        if out="$("$MODDIR/scripts/adg.service.sh" "$act" 2>&1)"; then
          json_ok "{\"action\":\"$act\",\"output\":\"$(json_escape "$out")\"}"
        else
          json_err "$out"
          exit 1
        fi
        ;;
      toggle)
        target="$2"
        mode="${3:-$ADG_MODE}"
        if out="$("$MODDIR/scripts/adg.service.sh" toggle "$target" "$mode" 2>&1)"; then
          json_ok "{\"enabled\":$target,\"mode\":\"$(json_escape "$mode")\",\"output\":\"$(json_escape "$out")\"}"
        else
          json_err "$out"
          exit 1
        fi
        ;;
      status)
        st="$("$MODDIR/scripts/adg.service.sh" status)"
        json_ok "$st"
        ;;
      *)
        json_err "Unknown adg action: $act"
        exit 1
        ;;
    esac
    ;;

  adg_api)
    method="$1"
    endpoint="$2"
    body="$3"
    if out="$("$MODDIR/scripts/adg.service.sh" api "$method" "$endpoint" "$body" 2>&1)"; then
      [ -z "$out" ] && out="{}"
      json_ok "$out"
    else
      json_err "$out"
      exit 1
    fi
    ;;

  config_list)
    "$MODDIR/scripts/config_manager.sh" list
    ;;
  config_read)
    "$MODDIR/scripts/config_manager.sh" read "$1"
    ;;
  config_write)
    # Content passed via stdin
    "$MODDIR/scripts/config_manager.sh" write "$1"
    ;;
  config_backups)
    "$MODDIR/scripts/config_manager.sh" backups
    ;;
  config_backup)
    "$MODDIR/scripts/config_manager.sh" backup
    ;;
  config_restore)
    "$MODDIR/scripts/config_manager.sh" restore "$1"
    ;;

  app_list)
    "$MODDIR/scripts/app_list.sh"
    ;;

  geodata_update)
    "$MODDIR/scripts/geodata_update.sh" "$1" "$2"
    ;;

  fetch_url)
    url="$1"
    if [ -z "$url" ]; then
      json_err "URL is required"
      exit 1
    fi
    tmp_fetch="$RUN_DIR/fetch_url.$$"
    if http_get "$url" "$tmp_fetch"; then
      content="$(cat "$tmp_fetch" 2>/dev/null)"
      rm -f "$tmp_fetch"
      json_ok "{\"content\":\"$(json_escape "$content")\"}"
    else
      rm -f "$tmp_fetch"
      json_err "Failed to fetch URL"
      exit 1
    fi
    ;;

  read_log)
    target="$1"
    lines="${2:-200}"
    case "$target" in
      dae)     file="$DAE_LOG" ;;
      adg)     file="$ADG_LOG" ;;
      watcher) file="$WATCHER_LOG" ;;
      service) file="$SERVICE_LOG" ;;
      *) json_err "Unknown log target: $target"; exit 1 ;;
    esac
    if [ -f "$file" ]; then
      content="$(tail -n "$lines" "$file" 2>/dev/null)"
    else
      content=""
    fi
    json_ok "{\"target\":\"$target\",\"content\":\"$(json_escape "$content")\"}"
    ;;

  clear_log)
    target="$1"
    case "$target" in
      dae)     file="$DAE_LOG" ;;
      adg)     file="$ADG_LOG" ;;
      watcher) file="$WATCHER_LOG" ;;
      service) file="$SERVICE_LOG" ;;
      *) json_err "Unknown log target: $target"; exit 1 ;;
    esac
    : > "$file" 2>/dev/null || true
    json_ok "{\"cleared\":\"$target\"}"
    ;;

  *)
    json_err "Unknown command: $cmd"
    exit 1
    ;;
esac
