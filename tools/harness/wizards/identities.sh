#!/usr/bin/env bash

set -euo pipefail


if [[ -t 1 ]] && command -v tput >/dev/null 2>&1 && [[ "$(tput colors 2>/dev/null || echo 0)" -ge 8 ]]; then
  BOLD=$(tput bold); DIM=$(tput dim); RESET=$(tput sgr0)
  BLUE=$(tput setaf 4); GREEN=$(tput setaf 2); YELLOW=$(tput setaf 3)
else
  BOLD=""; DIM=""; RESET=""; BLUE=""; GREEN=""; YELLOW=""
fi

TOTAL_STAGES=0

_STAGE_INDEX=0
ENV_FILE="${ENV_FILE:-.env}"
WRITTEN_ENV=()    
WRITTEN_SECRET=() 
SKIPPED=()        

AGENT_ITEMS=(
  kore.writer.app-id kore.writer.installation-id kore.writer.private-key
  kore.reviewer.app-id kore.reviewer.installation-id kore.reviewer.private-key
  kore.orchestrator.app-id kore.orchestrator.installation-id kore.orchestrator.private-key
  kore.reader.app-id kore.reader.installation-id kore.reader.private-key
)
JUDGE_ITEMS=(kore.judge.pat kore.judge.app-id kore.judge.installation-id kore.judge.private-key)
JUDGE_VM=kore-judge
JUDGE_USER=judge
OVERLAY_FILE="${KORE_LOCAL_OVERLAY:-$(cd "$(dirname "$0")/../../.." && pwd)/infra/environments/local/environment.yaml}"

judge_queue_on() {
  [[ -f "$OVERLAY_FILE" ]] || return 1
  grep -Eq '"judge-queue"[[:space:]]*:[[:space:]]*true' "$OVERLAY_FILE"
}

read_keychain_items() {
  local item value sep=""
  JSON=""
  COUNT=0
  for item in "$@"; do
    if ! value=$(security find-generic-password -s "$item" -a "$ACCOUNT" -w 2>/dev/null) || [[ -z "$value" ]]; then
      note "$item is not in the keychain, so it is not sent"
      continue
    fi
    if [[ ! "$value" =~ ^[A-Za-z0-9_+/=.:-]+$ ]]; then
      warn "$item holds a character the transfer cannot place in JSON safely; recreate it with \`bash tools/harness/wizards/identities.sh\`"
      exit 1
    fi
    JSON+="$sep\"$item\":\"$value\""
    sep=","
    COUNT=$((COUNT + 1))
    printf '  %s✓ read%s keychain item %s\n' "$GREEN" "$RESET" "$item"
  done
  unset value
  JSON="{$JSON}"
}

transfer_to_judge() {
  local vps="$1" age_pub remote
  local store='~/.config/kore/identities.sops.json'

  banner "Send the judge identity to $JUDGE_VM, through $vps"

  stage "Check you are ready"
  say "The judge host is the VM $JUDGE_VM on $vps. It runs no SSH server, so the values go through $vps with incus exec."
  if (( DRY_RUN )); then
    note "Dry run: nothing is read from the keychain or sent."
  else
    note "Values go from your keychain to $vps over ssh stdin, then into the VM. No file or command line holds one."
    command -v security >/dev/null 2>&1 || { warn "needs macOS's \`security\` tool: run this on the Mac"; exit 1; }
    command -v ssh >/dev/null 2>&1 || { warn "needs \`ssh\`"; exit 1; }
  fi

  stage "Read the judge identities from the keychain"
  if (( DRY_RUN )); then
    for item in "${JUDGE_ITEMS[@]}"; do note "[dry run] would read keychain item $item"; done
  else
    read_keychain_items "${JUDGE_ITEMS[@]}"
    if (( COUNT == 0 )); then
      warn "no judge identity in the keychain, so there is nothing to send; run \`bash tools/harness/wizards/identities.sh\` first"
      exit 1
    fi
  fi

  stage "Read the judge VM's age public key"
  if (( DRY_RUN )); then
    note "[dry run] would ask $JUDGE_VM on $vps for its age public key (age-keygen -y)"
    age_pub="age1dryrun"
  else
    age_pub=$(ssh -- "$vps" "incus exec $JUDGE_VM -- runuser -l $JUDGE_USER -c 'mise exec -- age-keygen -y ~/.config/sops/age/keys.txt'" 2>/dev/null | paste -sd, -) || age_pub=""
    if [[ ! "$age_pub" =~ ^age1[a-z0-9]+(,age1[a-z0-9]+)*$ ]]; then
      warn "could not read an age public key on $JUDGE_VM through $vps"
      say "Run the playbook so the judge role creates the key on $JUDGE_VM, then rerun this step."
      exit 1
    fi
    printf '  %s✓ read%s the age public key of %s\n' "$GREEN" "$RESET" "$JUDGE_VM"
  fi

  stage "Send the judge identities, encrypted"
  if (( DRY_RUN )); then
    note "[dry run] would send ${JUDGE_ITEMS[*]} to $JUDGE_VM on $vps, encrypted to its age key, into $store"
    return 0
  fi
  confirm "Send $COUNT judge identity item(s) to $JUDGE_VM on $vps, replacing its identity store?" || exit 1
  remote="incus exec $JUDGE_VM -- runuser -l $JUDGE_USER -c 'umask 077 && mkdir -p ~/.config/kore && { mise exec -- sops --config /dev/null encrypt --age $age_pub --input-type json --output-type json /dev/stdin > ~/.config/kore/identities.sops.json.new && mv ~/.config/kore/identities.sops.json.new ~/.config/kore/identities.sops.json; } || { rm -f ~/.config/kore/identities.sops.json.new; exit 1; }'"
  if printf '%s' "$JSON" | ssh -- "$vps" "$remote"; then
    unset JSON
    printf '  %s✓ stored%s the judge identities on %s, encrypted\n' "$GREEN" "$RESET" "$JUDGE_VM"
  else
    unset JSON
    warn "could not store the judge identities on $JUDGE_VM through $vps; is sops installed in the VM?"
    exit 1
  fi
}

removal_note() {
  local host="$1"
  shift
  note "removes from $host (its store is replaced without them): $*"
}

_clear() {
  [[ -t 1 ]] || return 0
  if command -v tput >/dev/null 2>&1 && tput clear 2>/dev/null; then return 0; fi
  printf '\033[2J\033[3J\033[H'
}

banner() {
  _clear
  printf '\n%s%s  %s%s\n' "$BOLD" "$BLUE" "$1" "$RESET"
  printf '%s  %s stages%s\n\n' "$DIM" "$TOTAL_STAGES" "$RESET"
  printf '%s  You drive the browser; this wizard tells you exactly what to do and\n' "$DIM"
  printf '  captures the values you copy back. Stop any time with Ctrl-C and re-run\n'
  printf '  later, since it remembers values already saved.%s\n' "$RESET"
  pause "Ready to start?"
}

stage() {
  _clear
  _STAGE_INDEX=$((_STAGE_INDEX + 1))
  printf '\n%s%s▸ Stage %s/%s · %s%s\n' \
    "$BOLD" "$BLUE" "$_STAGE_INDEX" "$TOTAL_STAGES" "$1" "$RESET"
}

say()  { printf '  %s\n' "$1"; }
step() { printf '  %s•%s %s\n' "$BLUE" "$RESET" "$1"; }
note() { printf '  %s%s%s\n' "$DIM" "$1" "$RESET"; }
warn() { printf '  %s⚠ %s%s\n' "$YELLOW" "$1" "$RESET"; }

open_url() {
  local url="$1"
  printf '  %s↗ opening%s %s\n' "$GREEN" "$RESET" "$url"
  { if   command -v wslview     >/dev/null 2>&1; then wslview "$url"
    elif command -v explorer.exe >/dev/null 2>&1; then explorer.exe "$url"
    elif command -v xdg-open    >/dev/null 2>&1; then xdg-open "$url"
    elif command -v open        >/dev/null 2>&1; then open "$url"
    else false; fi
  } >/dev/null 2>&1 || warn "couldn't open a browser, so visit it manually: $url"
}

pause() {
  printf '  %s%s%s ' "$DIM" "${1:-Press Enter to continue}" "$RESET"
  read -r _ || true
}

confirm() {
  local reply=""
  printf '  %s? %s [y/N] ' "$YELLOW" "$1"
  read -r reply || true
  [[ "$reply" =~ ^[Yy] ]]
}

_existing() {
  [[ -f "$ENV_FILE" ]] || return 1
  local line value sq="'\\''"; line=$(grep -E "^${1}=" "$ENV_FILE" | tail -n1) || return 1
  value="${line#*=}"
  if [[ "$value" == \'*\' ]]; then value="${value:1:${#value}-2}"; value="${value//"$sq"/\'}"
  elif [[ "$value" == \"*\" ]]; then
    value="${value:1:${#value}-2}"
    [[ "$value" == *[\\\$\"]* ]] && return 1   
  fi
  printf '%s' "$value"
}

ask() {
  local key="$1" prompt="$2" current input s=$'\001' e=$'\002' p rc=0
  current=$(_existing "$key" || true)
  p="  $s$BOLD$e$prompt$s$RESET$e "
  [[ -n "$current" ]] && p+="$s$DIM$e[Enter keeps current]$s$RESET$e "
  read -e -r -p "$p" input || rc=1
  if (( rc )) && [[ -z "$input" ]]; then return 1; fi
  [[ -z "$input" && -n "$current" ]] && input="$current"
  printf -v "$key" '%s' "$input"
}

ask_secret() {
  local key="$1" prompt="$2" current input rc=0
  current=$(_existing "$key" || true)
  if [[ -n "$current" ]]; then
    printf '  %s%s%s %s[Enter keeps current]%s ' "$BOLD" "$prompt" "$RESET" "$DIM" "$RESET"
  else
    printf '  %s%s%s ' "$BOLD" "$prompt" "$RESET"
  fi
  read -rs input || rc=1
  printf '\n'
  if (( rc )) && [[ -z "$input" ]]; then return 1; fi
  [[ -z "$input" && -n "$current" ]] && input="$current"
  printf -v "$key" '%s' "$input"
}

write_env() {
  local key="$1" value="$2" tmp sq="'\\''"
  [[ -e "$ENV_FILE" ]] || (umask 077 && : > "$ENV_FILE")
  tmp=$(mktemp)
  grep -vE "^${key}=" "$ENV_FILE" > "$tmp" || true
  printf "%s='%s'\n" "$key" "${value//\'/$sq}" >> "$tmp"
  cat "$tmp" > "$ENV_FILE"
  rm -f "$tmp"
  printf -v "$key" '%s' "$value"
  WRITTEN_ENV+=("$key")
  printf '  %s✓ wrote%s %s → %s\n' "$GREEN" "$RESET" "$key" "$ENV_FILE"
}

set_secret() {
  local name="$1" value="$2"
  if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
    if printf '%s' "$value" | gh secret set "$name" >/dev/null 2>&1; then
      WRITTEN_SECRET+=("$name")
      printf '  %s✓ set%s GitHub secret %s\n' "$GREEN" "$RESET" "$name"
      return
    fi
  fi
  SKIPPED+=("GitHub secret $name (set it manually: gh secret set $name)")
  warn "skipped GitHub secret $name: gh not ready; set it later"
}

set_var() {
  local name="$1" value="$2"
  if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
    if gh variable set "$name" --body "$value" >/dev/null 2>&1; then
      printf '  %s✓ set%s GitHub variable %s\n' "$GREEN" "$RESET" "$name"
      return
    fi
  fi
  SKIPPED+=("GitHub variable $name")
  warn "skipped GitHub variable $name, gh not ready; set it later"
}

finish() {
  _clear
  printf '\n%s%s  ✓ Setup complete%s\n' "$BOLD" "$GREEN" "$RESET"
  (( ${#WRITTEN_ENV[@]} ))    && note "wrote ${#WRITTEN_ENV[@]} value(s) to $ENV_FILE: ${WRITTEN_ENV[*]}"
  (( ${#WRITTEN_SECRET[@]} )) && note "set ${#WRITTEN_SECRET[@]} GitHub secret(s): ${WRITTEN_SECRET[*]}"
  if (( ${#SKIPPED[@]} )); then
    printf '\n'; warn "still to do by hand:"
    for s in "${SKIPPED[@]}"; do note "  - $s"; done
  fi
  printf '\n'
}


run_wizard() {

TOTAL_STAGES=14
ORG="corekraft"
REPO="corekraft/kore"
ACCOUNT="kore"
ENV_FILE=/dev/null

USAGE='Usage: identities.sh [--dry-run] [--transfer <user@host> [--no-judge]] [--judge <user@vps>] [--reader]'
DRY_RUN=0
TRANSFER_HOST=""
JUDGE_HOST=""
NO_JUDGE=0
READER_ONLY=0
while (( $# )); do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --no-judge) NO_JUDGE=1 ;;
    --reader) READER_ONLY=1 ;;
    --transfer)
      [[ $# -ge 2 ]] || { printf -- '--transfer needs a host. %s\n' "$USAGE" >&2; exit 2; }
      TRANSFER_HOST="$2"
      [[ "$TRANSFER_HOST" =~ ^[A-Za-z0-9_][A-Za-z0-9._@-]*$ ]] || { printf 'Not a host: %s. %s\n' "$TRANSFER_HOST" "$USAGE" >&2; exit 2; }
      shift ;;
    --judge)
      [[ $# -ge 2 ]] || { printf -- '--judge needs a host. %s\n' "$USAGE" >&2; exit 2; }
      JUDGE_HOST="$2"
      [[ "$JUDGE_HOST" =~ ^[A-Za-z0-9_][A-Za-z0-9._@-]*$ ]] || { printf 'Not a host: %s. %s\n' "$JUDGE_HOST" "$USAGE" >&2; exit 2; }
      shift ;;
    *) printf 'Unknown option %s. %s\n' "$1" "$USAGE" >&2; exit 2 ;;
  esac
  shift
done
if (( NO_JUDGE )) && [[ -z "$TRANSFER_HOST" ]]; then
  printf -- '--no-judge goes with --transfer <user@host>. %s\n' "$USAGE" >&2
  exit 2
fi
if [[ -n "$JUDGE_HOST" && -n "$TRANSFER_HOST" ]]; then
  printf -- '--judge sends only to the judge host, so it cannot go with --transfer. %s\n' "$USAGE" >&2
  exit 2
fi
if (( READER_ONLY )) && [[ -n "$TRANSFER_HOST$JUDGE_HOST" ]]; then
  printf -- '--reader sets up the kore-reader App only, so it cannot go with --transfer or --judge. %s\n' "$USAGE" >&2
  exit 2
fi

if (( DRY_RUN )); then
  open_url() { printf '  %s[dry run]%s would open %s\n' "$DIM" "$RESET" "$1"; }
  pause()    { :; }
  confirm()  { return 0; }
  ask()        { printf -v "$1" '%s' "dry-run-$1"; printf '  %s[dry run]%s %s (using a placeholder)\n' "$DIM" "$RESET" "$2"; }
  ask_secret() { printf -v "$1" '%s' "dry-run-secret"; printf '  %s[dry run]%s %s (using a placeholder)\n' "$DIM" "$RESET" "$2"; }
fi

keychain_store() {
  if (( DRY_RUN )); then
    printf '  %s[dry run]%s would store keychain item %s\n' "$DIM" "$RESET" "$1"
    return 0
  fi
  if printf 'add-generic-password -U -s %s -a %s -w %s\n' "$1" "$ACCOUNT" "$2" | security -i >/dev/null 2>&1; then
    printf '  %s✓ stored%s keychain item %s\n' "$GREEN" "$RESET" "$1"
  else
    warn "could not store keychain item $1; is the login keychain unlocked?"
    return 1
  fi
}

keychain_has() {
  if (( DRY_RUN )); then
    return 1
  fi
  security find-generic-password -s "$1" -a "$ACCOUNT" >/dev/null 2>&1
}

keep_item() {
  printf '  %s✓ kept%s keychain item %s, already stored; not changed\n' "$GREEN" "$RESET" "$1"
}

transfer_identities() {
  local host="$1" omit_judge="$2" item age_pub remote items
  local store='$HOME/.config/kore/identities.sops.json'
  if (( omit_judge )); then
    items=("${AGENT_ITEMS[@]}")
  else
    items=("${AGENT_ITEMS[@]}" "${JUDGE_ITEMS[@]}")
  fi

  banner "Send the role identities to $host, encrypted at rest"

  stage "Check you are ready"
  say "The host keeps the identities in ~/.config/kore/identities.sops.json, encrypted to its own age key."
  note "Values go from your keychain to the host over ssh stdin. No file or command line holds one."
  if (( DRY_RUN )); then
    note "Dry run: nothing is read from the keychain or sent."
  else
    command -v security >/dev/null 2>&1 || { warn "needs macOS's \`security\` tool: run this on the Mac"; exit 1; }
    command -v ssh >/dev/null 2>&1 || { warn "needs \`ssh\`"; exit 1; }
  fi

  stage "Read the identities from the keychain"
  if (( DRY_RUN )); then
    for item in "${items[@]}"; do note "[dry run] would read keychain item $item"; done
  else
    read_keychain_items "${items[@]}"
    if (( COUNT == 0 )); then
      warn "no identity in the keychain, so there is nothing to send; run \`bash tools/harness/wizards/identities.sh\` first"
      exit 1
    fi
  fi

  stage "Read the host's age public key"
  if (( DRY_RUN )); then
    note "[dry run] would ask $host for its age public key (age-keygen -y)"
    age_pub="age1dryrun"
  else
    age_pub=$(ssh -- "$host" 'mise exec -- age-keygen -y "$HOME/.config/sops/age/keys.txt"' | paste -sd, -) || age_pub=""
    if [[ ! "$age_pub" =~ ^age1[a-z0-9]+(,age1[a-z0-9]+)*$ ]]; then
      warn "could not read an age public key on $host"
      say "Converge $host with Ansible from infra/hosts/vps, which installs age and sops, then rerun this step:"
      say "kore-agents: ansible-playbook --diff site.yaml --limit kore-agents"
      say "kore-agent-runner: ansible-playbook --diff epyc.yaml --limit kore-agent-runner"
      say "If the key file is missing on $host, create it there: age-keygen -o ~/.config/sops/age/keys.txt"
      exit 1
    fi
    printf '  %s✓ read%s the age public key of %s\n' "$GREEN" "$RESET" "$host"
  fi

  stage "Send the identities, encrypted"
  if (( omit_judge )); then
    removal_note "$host" "${JUDGE_ITEMS[@]}"
  fi
  if (( DRY_RUN )); then
    note "[dry run] would send the identities to $host, encrypted to its age key, into $store"
    return 0
  fi
  confirm "Send $COUNT identity item(s) to $host, replacing its identity store?" || exit 1
  remote="umask 077 && mkdir -p \"\$HOME/.config/kore\" && { mise exec -- sops --config /dev/null encrypt --age $age_pub --input-type json --output-type json /dev/stdin > \"\$HOME/.config/kore/identities.sops.json.new\" && mv \"\$HOME/.config/kore/identities.sops.json.new\" \"\$HOME/.config/kore/identities.sops.json\"; } || { rm -f \"\$HOME/.config/kore/identities.sops.json.new\"; exit 1; }"
  if printf '%s' "$JSON" | ssh -- "$host" "$remote"; then
    unset JSON
    printf '  %s✓ stored%s the identities on %s, encrypted\n' "$GREEN" "$RESET" "$host"
  else
    unset JSON
    warn "could not store the identities on $host; is sops installed there?"
    exit 1
  fi
}

if [[ -n "$JUDGE_HOST" ]]; then
  TOTAL_STAGES=4
  transfer_to_judge "$JUDGE_HOST"
  say "On $JUDGE_VM the judge reads these identities."
  finish
  return 0
fi

if [[ -n "$TRANSFER_HOST" ]]; then
  TOTAL_STAGES=4
  omit_judge=0
  if (( NO_JUDGE )) || judge_queue_on; then omit_judge=1; fi
  transfer_identities "$TRANSFER_HOST" "$omit_judge"
  say "On $TRANSFER_HOST the next \`harness review run <pr>\` reads these identities."
  finish
  return 0
fi

app_identity() {
  local label="$1" app="$2" repos="$3" perm
  shift 3
  local app_id_item="kore.$label.app-id" installation_item="kore.$label.installation-id"
  local key_item="kore.$label.private-key"

  stage "Create the $app GitHub App"
  if keychain_has "$app_id_item"; then
    keep_item "$app_id_item"
  else
    open_url "https://github.com/organizations/$ORG/settings/apps/new"
    step "GitHub App name: $app. Homepage URL: https://github.com/$REPO."
    step "Webhook: untick Active."
    for perm in "$@"; do step "Repository permissions: $perm"; done
    step "Where can this GitHub App be installed: Only on this account."
    step "Click Create GitHub App."
    ask APP_ID "Paste the App ID from the top of the App's page:"
    confirm "The App has exactly those permissions?" || exit 1
    keychain_store "$app_id_item" "$APP_ID" || exit 1
  fi

  stage "Store the $app private key in the keychain"
  if keychain_has "$key_item"; then
    keep_item "$key_item"
  else
    step "On the App's page, under Private keys, click Generate a private key."
    step "Your browser downloads a .pem file; that is the only time the key touches disk."
    ask PEM_PATH "Path of the downloaded .pem file:"
    if (( DRY_RUN )); then
      keychain_store "$key_item" "$PEM_PATH"
    else
      [[ -f "$PEM_PATH" ]] || { warn "no file at $PEM_PATH"; exit 1; }
      PEM_B64=$(base64 < "$PEM_PATH" | tr -d '\n')
      keychain_store "$key_item" "$PEM_B64" || exit 1
      unset PEM_B64
    fi
    if (( DRY_RUN )); then
      note "[dry run] would delete $PEM_PATH"
    elif confirm "Delete $PEM_PATH now? (rm -P overwrites it)"; then
      rm -P "$PEM_PATH" && printf '  %s✓ deleted%s the .pem\n' "$GREEN" "$RESET"
    else
      warn "the key is still on disk at $PEM_PATH; delete it yourself"
    fi
  fi

  stage "Install the $app App on $repos only"
  if keychain_has "$installation_item"; then
    keep_item "$installation_item"
  else
    open_url "https://github.com/organizations/$ORG/settings/apps/$app/installations"
    step "Click Install next to $ORG."
    step "Choose Only select repositories, pick $repos, and click Install."
    step "The page you land on ends in /installations/<number>. Copy that number."
    ask INSTALLATION_ID "Paste the installation number:"
    confirm "It is installed on $repos and no other repository?" || exit 1
    keychain_store "$installation_item" "$INSTALLATION_ID" || exit 1
  fi
}

if (( READER_ONLY )); then
  TOTAL_STAGES=4
  banner "Kore reader identity: the read-only kore-reader GitHub App"

  stage "Check you are ready"
  say "This creates the identity that polls GitHub for every agent, so polling stops using your login."
  note "Reader: GitHub App kore-reader, read only: contents, pull requests, issues, checks, actions, commit statuses and metadata."
  if (( DRY_RUN )); then
    note "Dry run: nothing is opened, read, stored or deleted."
  else
    command -v security >/dev/null 2>&1 || { warn "needs macOS's \`security\` tool"; exit 1; }
  fi
  confirm "You are an owner of the $ORG organization, so continue?" || exit 1

  app_identity reader kore-reader "kore and undercurrent" \
    "Contents → Read-only" \
    "Pull requests → Read-only" \
    "Issues → Read-only" \
    "Checks → Read-only" \
    "Actions → Read-only" \
    "Commit statuses → Read-only" \
    "Metadata → Read-only"

  say "The reader identity is in place. Next: \`bash tools/harness/wizards/identities.sh --transfer agent@kore-agents\` on the Mac sends it to kore-agents."
  finish
  return 0
fi

banner "Kore role identities: the writer, reviewer and orchestrator Apps and the judge"

stage "Check you are ready"
say "This creates the identities the roles use, so each role stops sharing yours."
note "Writer:       GitHub App kore-writer (contents:write, pull_requests:write, metadata:read)."
note "Reviewer:     GitHub App kore-reviewer (pull_requests:write, contents:read, metadata:read)."
note "Orchestrator: GitHub App kore-orchestrator (issues:write, pull_requests:write, contents:read, metadata:read)."
note "Judge:        a machine user with a fine-grained PAT."
if (( DRY_RUN )); then
  note "Dry run: nothing is opened, read, stored or deleted."
else
  command -v security >/dev/null 2>&1 || { warn "needs macOS's \`security\` tool"; exit 1; }
  gh auth status >/dev/null 2>&1 || { warn "run \`gh auth login\` as the repository owner first"; exit 1; }
  say "gh is signed in. The keychain items go in your login keychain."
fi
confirm "You are an owner of the $ORG organization, so continue?" || exit 1

stage "Create the kore-writer GitHub App"
open_url "https://github.com/organizations/$ORG/settings/apps/new"
step "GitHub App name: kore-writer. Homepage URL: https://github.com/$REPO."
step "Webhook: untick Active."
step "Repository permissions: Contents → Read and write; Pull requests → Read and write."
step "Leave Metadata as Read-only. Grant nothing else: no Actions, Administration or Workflows."
step "Where can this GitHub App be installed: Only on this account."
step "Click Create GitHub App."
ask WRITER_APP_ID "Paste the App ID from the top of the App's page:"
confirm "The App has exactly those three permissions?" || exit 1
keychain_store kore.writer.app-id "$WRITER_APP_ID"

stage "Store the App's private key in the keychain"
step "On the App's page, under Private keys, click Generate a private key."
step "Your browser downloads a .pem file; that is the only time the key touches disk."
ask PEM_PATH "Path of the downloaded .pem file:"
if (( DRY_RUN )); then
  keychain_store kore.writer.private-key "$PEM_PATH"
else
  [[ -f "$PEM_PATH" ]] || { warn "no file at $PEM_PATH"; exit 1; }
  PEM_B64=$(base64 < "$PEM_PATH" | tr -d '\n')
  keychain_store kore.writer.private-key "$PEM_B64" || exit 1
  unset PEM_B64
fi
if (( DRY_RUN )); then
  note "[dry run] would delete $PEM_PATH"
elif confirm "Delete $PEM_PATH now? (rm -P overwrites it)"; then
  rm -P "$PEM_PATH" && printf '  %s✓ deleted%s the .pem\n' "$GREEN" "$RESET"
else
  warn "the key is still on disk at $PEM_PATH; delete it yourself"
fi

stage "Install the App on $REPO only"
open_url "https://github.com/organizations/$ORG/settings/apps/kore-writer/installations"
step "Click Install next to $ORG."
step "Choose Only select repositories, pick kore, and click Install."
step "The page you land on ends in /installations/<number>. Copy that number."
ask WRITER_INSTALLATION_ID "Paste the installation number:"
confirm "It is installed on kore and no other repository?" || exit 1
keychain_store kore.writer.installation-id "$WRITER_INSTALLATION_ID"

stage "Create the judge machine user and its token"
step "In a private window, create a GitHub account for the judge (its own email address)."
ask JUDGE_LOGIN "Its username:"
open_url "https://github.com/$REPO/settings/access"
step "Invite $JUDGE_LOGIN as a collaborator with the Write role, then accept the invite as that user."
open_url "https://github.com/settings/personal-access-tokens/new"
step "Signed in as $JUDGE_LOGIN: resource owner $ORG, repository access Only select repositories → kore."
step "Repository permissions: Contents → Read and write; Pull requests → Read and write; Metadata → Read-only."
step "Generate the token and copy it (it is shown once)."
ask_secret JUDGE_PAT "Paste the token (hidden):"
if (( DRY_RUN )); then
  note "[dry run] would check the token with GitHub"
else
  seen=$(GH_TOKEN="$JUDGE_PAT" gh api user --jq .login 2>/dev/null || true)
  if [[ "$seen" != "$JUDGE_LOGIN" ]]; then
    warn "GitHub did not recognise that token as $JUDGE_LOGIN"
    exit 1
  fi
  printf '  %s✓ verified%s the token belongs to %s\n' "$GREEN" "$RESET" "$seen"
fi
keychain_store kore.judge.pat "$JUDGE_PAT" || exit 1
unset JUDGE_PAT

app_identity reviewer kore-reviewer "kore and undercurrent" \
  "Pull requests → Read and write" \
  "Contents → Read-only" \
  "Metadata → Read-only"

app_identity orchestrator kore-orchestrator "kore" \
  "Issues → Read and write" \
  "Pull requests → Read and write" \
  "Contents → Read-only" \
  "Metadata → Read-only"

app_identity judge kore-judge "kore and undercurrent" \
  "Pull requests → Read and write" \
  "Contents → Read-only" \
  "Metadata → Read-only"

say "Identities are in place. Next: \`harness ruleset sync --dry-run\`, then the owner's OK."
say "Break-glass after the sync removes your bypass is a logged manual ruleset edit."

finish
}

run_wizard "$@"; exit
