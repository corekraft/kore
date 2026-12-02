#!/bin/sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
entry="$here/../../../tools/kore/dist/src/cli/post-render.js"
if [ ! -f "$entry" ]; then
  echo "kore-patch: $entry is missing; run 'npm run build' in tools/kore" >&2
  exit 1
fi
exec node "$entry" "$@"
