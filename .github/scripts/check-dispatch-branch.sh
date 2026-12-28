set -euo pipefail

if [ "$EVENT_NAME" != workflow_dispatch ]; then
  exit 0
fi

case "$REF_NAME" in
  main | release-please--branches--main) exit 0 ;;
esac

echo "::error::check runs on a dispatch only on main and on release-please--branches--main, and this dispatch is on $REF_NAME. Dispatch check on one of those two branches, or open a pull request from $REF_NAME so its pull_request run posts the check." >&2
exit 1
