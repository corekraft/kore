#!/usr/bin/env bash
set -euo pipefail

stack=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
suborgs=""
address=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --suborgs)
      suborgs=${2:-}
      shift 2
      ;;
    --vault-address)
      address=${2:-}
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

if [ -n "$(git status --porcelain -- "$suborgs")" ] || ! git diff --quiet origin/main -- "$suborgs"; then
  printf 'The suborg list `%s` differs from the head of main. Commit it, merge it to main, then run the apply from the head of main.\n' "$suborgs" >&2
  exit 2
fi

if [ -n "$(git status --porcelain -- .)" ]; then
  printf 'The stack has changes that are not committed. Commit them or discard them, then run the apply from the head of main.\n' >&2
  exit 2
fi

printf 'Operator token: ' >&2
IFS= read -rs token || true
printf '\n' >&2

if [ -z "${token:-}" ]; then
  printf 'No operator token on stdin. Type the operator token at the prompt. The apply reads it from stdin only, and it ignores VAULT_TOKEN and TF_VAR_operator_token.\n' >&2
  exit 2
fi

for variable in $(compgen -e); do
  case "$variable" in
    VAULT_* | TF_VAR_*) unset "$variable" ;;
  esac
done

tofu init -input=false -backend=false -no-color </dev/null

printf '%s\n' "$token" | tofu plan -input=true -no-color -var-file="$suborgs" -var="vault_address=$address"

printf 'Apply this plan? Type yes: ' >&2
answer=""
IFS= read -r answer || true

if [ "$answer" != "yes" ]; then
  printf 'The plan was not applied. Nothing changed.\n' >&2
  exit 1
fi

printf '%s\n' "$token" | tofu apply -input=true -auto-approve -no-color -var-file="$suborgs" -var="vault_address=$address"
