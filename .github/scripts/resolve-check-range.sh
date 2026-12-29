set -euo pipefail

case "$EVENT_NAME" in
  pull_request)
    range=true
    base="$PR_BASE"
    head="$PR_HEAD"
    ;;
  workflow_dispatch)
    head="$SHA"
    case "$REF_NAME" in
      main)
        range=false
        base="$(git rev-parse "$SHA^")"
        ;;
      release-please--branches--main)
        range=true
        base="$(git merge-base origin/main "$SHA")"
        ;;
      *)
        range=false
        base="$(git merge-base origin/main "$SHA")"
        ;;
    esac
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
