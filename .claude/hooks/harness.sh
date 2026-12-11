#!/bin/sh
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
if [ -n "${KORE_HARNESS_BUNDLE:-}" ]; then
  bundle="$KORE_HARNESS_BUNDLE"
  source="KORE_HARNESS_BUNDLE"
else
  bundle="$root/skills/bin/harness.mjs"
  source="the worktree"
fi

guard=0
if [ "${1:-}" = "hook" ] && [ "${2:-}" = "guard" ]; then
  guard=1
fi

serve=0
if [ "${1:-}" = "hook" ] && { [ "${2:-}" = "guard" ] || [ "${2:-}" = "feedback" ]; } \
  && grep -Eq '"hook-server": *true' "$root/infra/environments/local/environment.yaml" 2>/dev/null; then
  serve=1
fi

if [ ! -f "$bundle" ]; then
  echo "harness bundle not found at $bundle (from $source)." >&2
  echo "Fix: in a terminal outside this session (a tool call inside it is blocked until the bundle exists), run \`npm ci --prefix tools/harness && mise run harness-build\`, or point KORE_HARNESS_BUNDLE at a built skills/bin/harness.mjs." >&2
  if [ "$guard" -eq 1 ]; then
    echo "Blocked: the guard hook cannot run without the bundle." >&2
    exit 2
  fi
  exit 1
fi

client="$(dirname "$bundle")/hook-client.mjs"
light="$(dirname "$bundle")/harness-guard.mjs"
ran="$bundle"
if [ "$serve" -eq 1 ] && [ -f "$client" ]; then
  set -- "$client" "$bundle" "$@"
elif [ "$guard" -eq 1 ] && [ "$#" -eq 2 ] && [ -f "$light" ] \
  && [ -z "$(find "$bundle" -newer "$light")" ]; then
  ran="$light"
  set -- "$light" "$@"
else
  set -- "$bundle" "$@"
fi

if [ "$guard" -eq 0 ]; then
  exec node "$@"
fi

NODE_COMPILE_CACHE="$root/.kore/compile-cache"
export NODE_COMPILE_CACHE
node "$@"
status=$?
if [ "$status" -ne 0 ] && [ "$status" -ne 2 ]; then
  echo "Blocked: the guard hook failed with exit $status (bundle $ran); a crashed guard must not allow the call. Rebuild it in a terminal outside this session: \`mise run harness-build\`." >&2
  exit 2
fi
exit "$status"
