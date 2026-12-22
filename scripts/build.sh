#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MODULE_DIR="$ROOT_DIR/module"
WEBUI_DIR="$ROOT_DIR/webui"
DAE_DIR="$ROOT_DIR/third_party/dae"
DIST_DIR="$ROOT_DIR/dist"

# Options (override via env vars):
#   TARGET_ARCH=arm64|amd64   (default: arm64)
#   BUILD_DAE=auto|true|false (default: auto; builds if submodule & go/clang exist)
TARGET_ARCH="${TARGET_ARCH:-arm64}"
BUILD_DAE="${BUILD_DAE:-auto}"

VERSION="$(grep '^version=' "$MODULE_DIR/module.prop" | cut -d= -f2)"
OUT_ZIP="$DIST_DIR/dae-for-kernelsu-${VERSION}-${TARGET_ARCH}.zip"

build_dae_core() {
  if [ "$BUILD_DAE" = "false" ]; then
    echo ">>> Skipping dae core build (BUILD_DAE=false)"
    return 0
  fi

  if [ ! -f "$DAE_DIR/Makefile" ]; then
    if [ "$BUILD_DAE" = "true" ]; then
      echo "ERROR: third_party/dae submodule is not initialized." >&2
      echo "Run: git submodule update --init --recursive" >&2
      exit 1
    fi
    echo ">>> Notice: third_party/dae not initialized; skipping dae build."
    return 0
  fi

  if ! command -v go >/dev/null 2>&1 || ! command -v clang >/dev/null 2>&1; then
    if [ "$BUILD_DAE" = "true" ]; then
      echo "ERROR: Building dae requires 'go' and 'clang' in PATH." >&2
      exit 1
    fi
    echo ">>> Notice: go or clang not found; skipping dae build."
    return 0
  fi

  echo ">>> Ensuring dae nested BPF header submodules..."
  git -C "$DAE_DIR" submodule update --init --recursive

  if [ -d "$ROOT_DIR/patches" ]; then
    for p in "$ROOT_DIR"/patches/*.patch; do
      [ -f "$p" ] || continue
      if git -C "$DAE_DIR" apply --reverse --check "$p" >/dev/null 2>&1; then
        echo ">>> Patch already applied: $(basename "$p")"
      else
        echo ">>> Applying patch: $(basename "$p")"
        git -C "$DAE_DIR" apply "$p"
      fi
    done
  fi

  echo ">>> Building dae core (linux/${TARGET_ARCH}) from submodule..."
  mkdir -p "$MODULE_DIR/bin"
  local dae_ver
  dae_ver="$(git -C "$DAE_DIR" describe --tags --always 2>/dev/null || echo 'submodule')"
  (
    cd "$DAE_DIR"
    unset CFLAGS CPPFLAGS CXXFLAGS LDFLAGS STRIP
    GOOS=linux GOARCH="$TARGET_ARCH" CGO_ENABLED=0 \
      make dae \
        GOARCH="$TARGET_ARCH" \
        CLANG="${CLANG:-clang}" \
        STRIP="${STRIP:-llvm-strip}" \
        CFLAGS="-O2 -Wall -Werror -DMAX_MATCH_SET_LEN=${MAX_MATCH_SET_LEN:-1024}" \
        OUTPUT="$MODULE_DIR/bin/dae" \
        VERSION="$dae_ver"
  )
  chmod 0755 "$MODULE_DIR/bin/dae"
  echo ">>> Built $MODULE_DIR/bin/dae ($dae_ver, linux/${TARGET_ARCH})"
}

build_dae_core

echo ">>> Building WebUI..."
(cd "$WEBUI_DIR" && pnpm install --frozen-lockfile=false && pnpm build)

echo ">>> Setting script permissions..."
chmod +x "$MODULE_DIR"/*.sh "$MODULE_DIR"/scripts/*.sh

echo ">>> Packaging KernelSU module..."
mkdir -p "$DIST_DIR"
rm -f "$OUT_ZIP"
(
  cd "$MODULE_DIR"
  python3 - "$OUT_ZIP" <<'PY'
import os, sys, zipfile
out = sys.argv[1]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as zf:
    for root, _, files in os.walk('.'):
        for f in sorted(files):
            if f == '.gitkeep':
                continue
            p = os.path.join(root, f)
            arc = os.path.relpath(p, '.')
            zf.write(p, arc)
print(f"Created {out}")
PY
)

echo ">>> Done: $OUT_ZIP"
