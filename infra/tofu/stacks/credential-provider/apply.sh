#!/usr/bin/env bash
set +ax
set -euo pipefail

for variable in $(compgen -e); do
  case "$variable" in
    GIT_* | TF_* | VAULT_*) unset "$variable" ;;
  esac
done

stack=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
suborgs=""
address=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --suborgs | --vault-address)
      if [ "$#" -lt 2 ]; then
        printf 'The flag `%s` needs a value. Pass the value after the flag, as in `%s <value>`.\n' "$1" "$1" >&2
        exit 2
      fi
      if [ "$1" = --suborgs ]; then suborgs=$2; else address=$2; fi
      shift 2
      ;;
    *)
      printf 'No flag named `%s`. Pass `--suborgs <file>` and `--vault-address <url>`.\n' "$1" >&2
      exit 2
      ;;
  esac
done

if [ -z "$suborgs" ]; then
  printf 'No suborg list. Pass the file that holds the list in git, for example `--suborgs kore-nonprod.tfvars`. The stack has no default list, so an apply with no list stops.\n' >&2
  exit 2
fi

if [ -z "$address" ]; then
  printf 'No OpenBao address. Pass the address of the OpenBao of kore-nonprod with `--vault-address <url>`.\n' >&2
  exit 2
fi

cd "$stack"

if ! git fetch --quiet origin main; then
  printf 'Cannot fetch origin main, so the head of main is unknown. Check the remote, then run the apply again.\n' >&2
  exit 2
fi

head=$(git rev-parse HEAD)
main=$(git rev-parse origin/main)
if [ "$head" != "$main" ]; then
  printf 'The apply runs only from the head of main. This checkout is at %s, and origin/main is at %s. Run `git switch --detach origin/main`, then run the apply again.\n' "$head" "$main" >&2
  exit 2
fi

if [ -L "$suborgs" ] || [ "${suborgs#*/}" != "$suborgs" ]; then
  printf 'The suborg list `%s` is a symbolic link or a path with a `/`. Pass the file name alone, such as `--suborgs kore-nonprod.tfvars`, for a plain file in the stack folder.\n' "$suborgs" >&2
  exit 2
fi

if [ ! -f "$suborgs" ] || ! git ls-files --error-unmatch -- "$suborgs" >/dev/null 2>&1; then
  printf 'The suborg list `%s` is not in git. Commit it to main, then run the apply from the head of main.\n' "$suborgs" >&2
  exit 2
fi

if ! suborg_status=$(git status --porcelain -- "$suborgs"); then
  printf 'The stack checks could not run: git status failed. Fix the checkout, then run the apply again.\n' >&2
  exit 2
fi
if [ -n "$suborg_status" ] || ! git diff --quiet origin/main -- "$suborgs"; then
  printf 'The suborg list `%s` differs from the head of main. Commit it, merge it to main, then run the apply from the head of main.\n' "$suborgs" >&2
  exit 2
fi

prefix=$(git rev-parse --show-prefix)
if ! porcelain=$(git status --porcelain --untracked-files=all --ignored -- .); then
  printf 'The stack checks could not run: git status failed. Fix the checkout, then run the apply again.\n' >&2
  exit 2
fi
grep_status=0
unexpected=$(printf '%s\n' "$porcelain" | grep -v -E "^!! ${prefix}(\.terraform/|terraform\.tfstate(\.backup)?\$)") || grep_status=$?
if [ "$grep_status" -gt 1 ]; then
  printf 'The stack checks could not run: grep failed. Fix the checkout, then run the apply again.\n' >&2
  exit 2
fi
if [ -n "$unexpected" ]; then
  printf '%s\n' "$unexpected" >&2
  printf 'The stack has changes that are not committed, or files that git ignores and OpenTofu would load. Commit or remove each path listed above, then run the apply from the head of main.\n' >&2
  exit 2
fi

if ! listing=$(git ls-files -v -- . "$suborgs"); then
  printf 'The stack checks could not run: git ls-files failed. Fix the checkout, then run the apply again.\n' >&2
  exit 2
fi
grep_status=0
hidden=$(printf '%s\n' "$listing" | grep -E '^[a-zS] ') || grep_status=$?
if [ "$grep_status" -gt 1 ]; then
  printf 'The stack checks could not run: grep failed. Fix the checkout, then run the apply again.\n' >&2
  exit 2
fi
if [ -n "$hidden" ]; then
  printf '%s\n' "$hidden" >&2
  printf 'git hides these paths from status and diff, with assume-unchanged or skip-worktree. Clear the bit with `git update-index --no-assume-unchanged` or `--no-skip-worktree`, then run the apply again.\n' >&2
  exit 2
fi

unset token
printf 'Operator token: ' >&2
IFS= read -rs token || true
printf '\n' >&2
case "$token" in
  '')
    printf 'No operator token. Type the operator token at the prompt, or pipe it as the first line of stdin. The apply reads the token from stdin only.\n' >&2
    exit 2
    ;;
  *[!A-Za-z0-9._-]*)
    printf 'The operator token holds a character that the variable file cannot carry. An operator token holds letters, digits, dots, underscores and hyphens only. Check the token, then run the apply again.\n' >&2
    exit 2
    ;;
esac

printf 'All checks pass. This change reads the operator token and applies nothing. The apply that the person approves is a later change.\n' >&2
exit 2
