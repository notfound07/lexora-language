#!/bin/sh
set -eu
base=/usr/lib/lexora
unset NODE_OPTIONS NODE_PATH
if [ -x "$base/node" ]; then
  exec "$base/node" "$base/lexora.cjs" "$@"
fi
if command -v node >/dev/null && node -e 'const [x,y]=process.versions.node.split(".").map(Number); process.exit(x>24 || x===24 && y>=18 ? 0 : 1)' 2>/dev/null; then
  exec node "$base/lexora.cjs" "$@"
fi
umask 077
name=node-v24.24.0-linux-@CPU@
cache=${XDG_CACHE_HOME:-"$HOME/.cache"}/lexora
runtime="$cache/$name"
if [ ! -x "$runtime/bin/node" ]; then
  if [ "$(id -u)" = 0 ]; then
    echo "Run lexora as a normal user to set up its private runtime." >&2
    exit 3
  fi
  echo "Installing the private Lexora runtime from nodejs.org. This requires an internet connection once." >&2
  mkdir -p "$cache"
  temp=$(mktemp -d "$cache/partial.XXXXXXXX")
  trap 'rm -rf "$temp"' EXIT
  curl -q --proto '=https' --proto-redir '=https' --fail --silent --show-error --location --connect-timeout 15 --max-time 300 "https://nodejs.org/download/release/v24.24.0/$name.tar.xz" -o "$temp/runtime.tar.xz"
  (cd "$temp" && printf '%s  runtime.tar.xz\n' '@HASH@' | sha256sum --check --status -) || { echo 'Runtime verification failed.' >&2; exit 3; }
  tar -xJf "$temp/runtime.tar.xz" -C "$temp" "$name/bin/node" "$name/LICENSE"
  "$temp/$name/bin/node" "$base/lexora.cjs" version >/dev/null
  mv -T "$temp/$name" "$runtime" || test -x "$runtime/bin/node"
  rm -rf "$temp"
  trap - EXIT
fi
exec "$runtime/bin/node" "$base/lexora.cjs" "$@"

