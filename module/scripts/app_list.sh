#!/system/bin/sh
# List installed Android apps as JSON (fast single-pass awk implementation)

MODDIR="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
. "$MODDIR/scripts/common.sh"

if [ -r /data/system/packages.list ]; then
  out="$(awk '
    BEGIN { printf "["; first = 1 }
    NF >= 2 {
      pkg = $1
      uid = $2 + 0
      seinfo = (NF >= 5) ? $5 : ""
      gsub(/\\/, "\\\\", pkg)
      gsub(/"/, "\\\"", pkg)
      is_sys = (uid < 10000 || seinfo ~ /platform/) ? "true" : "false"
      if (!first) printf ","
      first = 0
      printf "{\"package\":\"%s\",\"uid\":%d,\"is_system\":%s}", pkg, uid, is_sys
    }
    END { printf "]" }
  ' /data/system/packages.list 2>/dev/null)"
  json_ok "${out:-[]}"
elif command -v pm >/dev/null 2>&1; then
  out="$(pm list packages 2>/dev/null | awk '
    BEGIN { printf "["; first = 1 }
    /^package:/ {
      pkg = substr($0, 9)
      gsub(/\r/, "", pkg)
      gsub(/\\/, "\\\\", pkg)
      gsub(/"/, "\\\"", pkg)
      if (!first) printf ","
      first = 0
      printf "{\"package\":\"%s\",\"uid\":0,\"is_system\":false}", pkg
    }
    END { printf "]" }
  ')"
  json_ok "${out:-[]}"
else
  json_ok "[]"
fi
