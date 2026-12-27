#!/usr/bin/env bash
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

printf 'All checks pass. This change applies nothing and reads no token. The apply that the person approves is a later change.\n' >&2
exit 2
