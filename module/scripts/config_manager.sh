#!/system/bin/sh
# Safe configuration manager: list, read, atomic write with dae validate, backup & restore

MODDIR="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
. "$MODDIR/scripts/common.sh"

load_module_conf

resolve_target_path() {
  name="$1"
  case "$name" in
    config.dae) echo "$MAIN_CONFIG" ;;
    01-global.dae|02-subscription.dae|03-node.dae|04-group.dae|05-dns.dae|06-routing.dae)
      echo "$CONFIG_D_DIR/$name"
      ;;
    AdGuardHome.yaml)
      echo "$ADG_CONFIG"
      ;;
    module.conf)
      echo "$MODULE_CONF"
      ;;
    *)
      # Allow safe custom .dae inside config.d/
      if printf '%s' "$name" | grep -Eq '^[a-zA-Z0-9._-]+\.dae$'; then
        echo "$CONFIG_D_DIR/$name"
      else
        echo ""
      fi
      ;;
  esac
}

list_files() {
  out="["
  first="true"
  for p in "$MAIN_CONFIG" "$CONFIG_D_DIR"/*.dae "$ADG_CONFIG" "$MODULE_CONF"; do
    [ -f "$p" ] || continue
    base="$(basename "$p")"
    size="$(wc -c < "$p" 2>/dev/null | tr -d ' ')"
    if [ "$first" = "true" ]; then first="false"; else out="${out},"; fi
    out="${out}{\"name\":\"$(json_escape "$base")\",\"path\":\"$(json_escape "$p")\",\"size\":${size:-0}}"
  done
  out="${out}]"
  json_ok "$out"
}

read_file() {
  target="$(resolve_target_path "$1")"
  if [ -z "$target" ] || [ ! -f "$target" ]; then
    json_err "Config file not found: $1"
    return 1
  fi
  content="$(cat "$target" 2>/dev/null)"
  json_ok "{\"name\":\"$(json_escape "$1")\",\"content\":\"$(json_escape "$content")\"}"
}

backup_config() {
  ts="$(date '+%Y%m%d_%H%M%S' 2>/dev/null || echo 'backup')"
  dst="$BACKUP_DIR/backup_${ts}.tar.gz"
  tar -czf "$dst" -C "$DATA_DIR" config module.conf adg/AdGuardHome.yaml 2>/dev/null || return 1
  # Prune old backups
  keep="${BACKUP_KEEP:-10}"
  ls -1t "$BACKUP_DIR"/backup_*.tar.gz 2>/dev/null | tail -n +"$((keep + 1))" | xargs rm -f 2>/dev/null || true
  echo "$dst"
}

write_file_from_stdin() {
  name="$1"
  target="$(resolve_target_path "$name")"
  if [ -z "$target" ]; then
    json_err "Invalid config file name: $name"
    return 1
  fi
  tmp_stage="$RUN_DIR/stage_write.$$"
  cat > "$tmp_stage"

  # If editing a .dae file and dae binary exists, validate merged config before replacing
  case "$name" in
    *.dae)
      if [ -x "$DAE_BIN" ]; then
        stage_dir="$RUN_DIR/validate_$$"
        mkdir -p "$stage_dir/config.d"
        cp -a "$CONFIG_DIR/." "$stage_dir/" 2>/dev/null || true
        if [ "$name" = "config.dae" ]; then
          cp "$tmp_stage" "$stage_dir/config.dae"
        else
          cp "$tmp_stage" "$stage_dir/config.d/$name"
        fi
        if ! err_out="$("$DAE_BIN" validate -c "$stage_dir/config.dae" 2>&1)"; then
          rm -rf "$stage_dir" "$tmp_stage"
          json_err "Validation failed: $err_out"
          return 1
        fi
        rm -rf "$stage_dir"
      fi
      ;;
  esac

  backup_config >/dev/null 2>&1 || true
  mv "$tmp_stage" "$target"
  case "$name" in
    *.dae) chmod 0640 "$target" 2>/dev/null || true ;;
  esac
  json_ok "{\"saved\":true,\"name\":\"$(json_escape "$name")\"}"
}

list_backups() {
  out="["
  first="true"
  for f in $(ls -1t "$BACKUP_DIR"/backup_*.tar.gz 2>/dev/null); do
    [ -f "$f" ] || continue
    base="$(basename "$f")"
    size="$(wc -c < "$f" 2>/dev/null | tr -d ' ')"
    if [ "$first" = "true" ]; then first="false"; else out="${out},"; fi
    out="${out}{\"name\":\"$(json_escape "$base")\",\"size\":${size:-0}}"
  done
  out="${out}]"
  json_ok "$out"
}

restore_backup() {
  base="$1"
  if ! printf '%s' "$base" | grep -Eq '^backup_[0-9_]+\.tar\.gz$'; then
    json_err "Invalid backup name"
    return 1
  fi
  src="$BACKUP_DIR/$base"
  if [ ! -f "$src" ]; then
    json_err "Backup not found: $base"
    return 1
  fi
  tar -xzf "$src" -C "$DATA_DIR" 2>/dev/null || {
    json_err "Failed to extract backup"
    return 1
  }
  json_ok "{\"restored\":\"$(json_escape "$base")\"}"
}

case "$1" in
  list)    list_files ;;
  read)    read_file "$2" ;;
  write)   write_file_from_stdin "$2" ;;
  backups) list_backups ;;
  restore) restore_backup "$2" ;;
  backup)
    f="$(backup_config)" || { json_err "Backup failed"; exit 1; }
    json_ok "{\"created\":\"$(json_escape "$(basename "$f")")\"}"
    ;;
  *)
    echo "Usage: $0 {list|read <name>|write <name>|backups|restore <file>|backup}" >&2
    exit 1
    ;;
esac
