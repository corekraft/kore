set -euo pipefail

case "$EVENT_NAME" in
  pull_request)
    range=true
    base="$PR_BASE"
    head="$PR_HEAD"
    ;;
  workflow_dispatch)
    head="$SHA"
    if [ "$REF_NAME" = main ]; then
      range=false
      base="$(git rev-parse "$SHA^")"
    else
      range=true
      base="$(git merge-base origin/main "$SHA")"
    fi
    ;;
  *)
    range=false
    base="$PUSH_BEFORE"
    head="$SHA"
    ;;
esac

{
  echo "range=$range"
  echo "base=$base"
  echo "head=$head"
} >> "$GITHUB_OUTPUT"
