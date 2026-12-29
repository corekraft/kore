#!/usr/bin/env bash
set -uo pipefail

if [ "${KORE_RUN_NIGHTLY:-}" != "1" ]; then
  echo "skipped: set KORE_RUN_NIGHTLY=1 to create, purge and destroy the local k3d cluster" >&2
  exit 0
fi

if command -v timeout >/dev/null 2>&1; then
  timeout_bin=timeout
elif command -v gtimeout >/dev/null 2>&1; then
  timeout_bin=gtimeout
else
  echo "GNU timeout is required so a hung stage is killed and named; on macOS run: brew install coreutils (provides gtimeout)" >&2
  exit 2
fi

script_dir="$(cd "${BASH_SOURCE[0]%/*}" && pwd)"
cd "$script_dir/../../.."

stage_limit="${KORE_NIGHTLY_STAGE_TIMEOUT:-45m}"
kill_after="${KORE_NIGHTLY_KILL_AFTER:-60s}"
environment=nightly
failed=()
skipped=()
started=$SECONDS

read -r -a kore_cmd <<<"${KORE_NIGHTLY_KORE:-mise exec -- npm --prefix tools/kore run --silent kore --}"
discover_cmd="${KORE_NIGHTLY_DISCOVER_CMD:-mise exec -- node -e 'const { scripts } = require(\"./tools/kore/package.json\"); console.log(Object.keys(scripts).filter((name) => name.startsWith(\"test:live\")).join(\"\\n\"));'}"
read -r -a age_keygen_cmd <<<"${KORE_NIGHTLY_AGE_KEYGEN:-mise exec -- age-keygen}"
read -r -a sops_cmd <<<"${KORE_NIGHTLY_SOPS:-mise exec -- sops}"
meminfo="${KORE_NIGHTLY_MEMINFO:-/proc/meminfo}"
read -r -a suite_cmd <<<"${KORE_NIGHTLY_SUITE_CMD:-mise exec -- npm --prefix tools/kore run --silent}"
read -r -a gh_cmd <<<"${KORE_NIGHTLY_GH:-gh}"
read -r -a sudo_cmd <<<"${KORE_NIGHTLY_SUDO:-sudo}"
read -r -a node_cmd <<<"${KORE_NIGHTLY_NODE:-mise exec -- node}"
host_os="${KORE_NIGHTLY_HOST_OS:-$(uname -s)}"

run_stage() {
  local name="$1"
  shift
  printf '\n== %s\n' "$name" >&2
  local start=$SECONDS
  "$timeout_bin" --kill-after="$kill_after" "$stage_limit" "$@"
  local status=$?
  if [ "$status" -eq 124 ]; then
    echo "FAILED: $name hung past $stage_limit and was stopped by timeout; see the log above for the last output" >&2
    failed+=("$name (timed out)")
  elif [ "$status" -eq 137 ]; then
    echo "FAILED: $name was killed by SIGKILL (exit 137): it ignored SIGTERM at the $stage_limit limit, or the host killed it (out of memory?)" >&2
    failed+=("$name (killed)")
  elif [ "$status" -ne 0 ]; then
    echo "FAILED: $name exited $status after $((SECONDS - start))s" >&2
    failed+=("$name")
  fi
  return "$status"
}

scratch_dir="infra/environments/$environment"
cluster="kore-$environment"
context="k3d-$cluster"
overlay_created=0
dns_link="$(printf 'kdns-%s' "$environment" | cut -c1-15)"
dns_link_address="${KORE_NIGHTLY_DNS_LINK_ADDRESS:-198.18.53.53/32}"
dns_link_created=0
work="$(mktemp -d)"
sampler_pid=""

sample_memory() {
  [ -r "$meminfo" ] || return 0
  local used
  used="$(awk '/^MemTotal:/ { total = $2 } /^MemAvailable:/ { avail = $2 } END { if (total > 0) printf "%d", (total - avail) / 1024 }' "$meminfo")"
  [ -n "$used" ] || return 0
  if [ "$used" -gt "$(cat "$work/peak" 2>/dev/null || echo 0)" ]; then
    echo "$used" >"$work/peak"
  fi
}

report_summary() {
  local duration=$((SECONDS - started)) peak="not measured"
  [ -s "$work/peak" ] && peak="$(cat "$work/peak") MiB"
  local text
  text="### nightly live proof ($environment)"$'\n'"- duration: ${duration}s"$'\n'"- peak memory: $peak"
  if [ "${#skipped[@]}" -gt 0 ]; then
    text="$text"$'\n'"- skipped (measurement-only): ${skipped[*]}"
  fi
  printf '\n%s\n' "$text" >&2
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    printf '%s\n' "$text" >>"$GITHUB_STEP_SUMMARY"
  fi
}

teardown() {
  local status=$?
  if [ "$overlay_created" -eq 1 ]; then
    if run_stage "teardown: purge the profile" "${kore_cmd[@]}" local down --environment "$environment" --prune --purge-data; then
      rm -rf "$scratch_dir"
      if [ -n "${exclude:-}" ] && [ -f "$exclude" ]; then
        grep -vxF "/$scratch_dir/" "$exclude" >"$work/exclude" || true
        cat "$work/exclude" >"$exclude"
      fi
    else
      echo "the scratch overlay $scratch_dir is kept; remove it by hand once the cluster $cluster is gone: k3d cluster delete $cluster && rm -rf ~/.kore/k3d/$cluster $scratch_dir" >&2
    fi
  fi
  if [ "$dns_link_created" -eq 1 ]; then
    "${sudo_cmd[@]}" ip link del "$dns_link" ||
      echo "the DNS route link $dns_link is kept; remove it by hand: sudo ip link del $dns_link" >&2
  fi
  [ -z "$sampler_pid" ] || kill "$sampler_pid" 2>/dev/null
  sample_memory
  report_summary
  rm -rf "$work"
  printf '\n== nightly summary\n' >&2
  [ "${#skipped[@]}" -eq 0 ] || printf 'skipped: %s\n' "${skipped[@]}" >&2
  if [ "${#failed[@]}" -gt 0 ]; then
    printf 'failed: %s\n' "${failed[@]}" >&2
    exit 1
  fi
  [ "$status" -eq 0 ] && echo "all stages passed" >&2
  exit "$status"
}
trap teardown EXIT

fail_setup() {
  echo "FAILED: $1" >&2
  failed+=("scratch environment setup")
  exit 1
}

create_scratch_overlay() {
  [ -z "$(git ls-files -- "$scratch_dir")" ] || fail_setup "$scratch_dir is committed; the nightly only creates and removes scratch overlays"
  local secret known=sops-canary.enc.yaml
  for secret in infra/environments/local/secrets/*.enc.yaml; do
    [ -e "$secret" ] || continue
    [ "${secret##*/}" = "$known" ] ||
      fail_setup "infra/environments/local/secrets/${secret##*/} is a secret the nightly does not know how to generate; teach nightly.sh to generate a fresh value for it (it cannot decrypt the owner's)"
  done

  [ ! -e "$scratch_dir" ] || fail_setup "$scratch_dir already exists; the nightly will not delete a directory it did not create. Remove it (and any cluster $cluster) by hand, then rerun"
  cp -R infra/environments/local "$scratch_dir" || fail_setup "could not copy the local overlay to $scratch_dir"
  overlay_created=1
  local policy="$scratch_dir/values/image-policy.yaml" policy_error
  policy_error="$("${node_cmd[@]}" -e '
    const fs = require("fs");
    const file = process.argv[1];
    let policy;
    try {
      policy = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      console.error(`${file} is not JSON: ${error.message}. Write infra/environments/local/values/image-policy.yaml as JSON, then rerun`);
      process.exit(1);
    }
    if (!Object.hasOwn(policy, "appSigners")) {
      console.error(`${file} has no appSigners key to remove; it is a copy of infra/environments/local/values/image-policy.yaml, which must keep appSigners for the local environment`);
      process.exit(1);
    }
    delete policy.appSigners;
    fs.writeFileSync(file, `${JSON.stringify(policy, null, 2)}\n`);
  ' "$policy" 2>&1)" || fail_setup "could not remove appSigners from $policy: $policy_error"
  ! grep -qF '"appSigners"' "$policy" ||
    fail_setup "$policy still holds appSigners after the removal, so the scratch overlay would keep a setting that only the local environment reads. Check that $policy is writable, then rerun"
  if exclude="$(git rev-parse --git-path info/exclude 2>/dev/null)"; then
    grep -qxF "/$scratch_dir/" "$exclude" 2>/dev/null || echo "/$scratch_dir/" >>"$exclude"
  fi
  local env_file="$scratch_dir/environment.yaml"
  sed -i.bak \
    -e "s/\"name\": \"local\"/\"name\": \"$environment\"/" \
    -e "s/\"kubeContext\": \"k3d-kore-local\"/\"kubeContext\": \"$context\"/" \
    -e "s/\"clusterName\": \"kore-local\"/\"clusterName\": \"$cluster\"/" \
    -e "s#infra/environments/local/#$scratch_dir/#g" \
    "$env_file" && rm -f "$env_file.bak"
  sed -i.bak -e 's/"undercurrent-delivery": true/"undercurrent-delivery": false/' "$env_file" && rm -f "$env_file.bak"
  grep -qF '"undercurrent-delivery": false' "$env_file" && ! grep -qF '"undercurrent-delivery": true' "$env_file" ||
    fail_setup "could not turn undercurrent-delivery off in $env_file: the local overlay turns it on while suborg-tenancy is off, a pair the platform up check refuses"
  local want
  ! grep -qF "infra/environments/local/" "$env_file" || fail_setup "could not rewrite $env_file: it still reads values from infra/environments/local"
  for want in "\"name\": \"$environment\"" "\"kubeContext\": \"$context\"" "\"clusterName\": \"$cluster\""; do
    grep -qF "$want" "$env_file" || fail_setup "could not rewrite $env_file: missing $want"
  done
  local collector="$scratch_dir/values/otel-collector.yaml"
  sed -i.bak \
    -e "s/\"value\": \"kore-local\"/\"value\": \"$cluster\"/" \
    -e "s/\"value\": \"local\"/\"value\": \"$environment\"/" \
    "$collector" && rm -f "$collector.bak"
  for want in "\"value\": \"$cluster\"" "\"value\": \"$environment\""; do
    grep -qF "$want" "$collector" || fail_setup "could not rewrite $collector: missing $want"
  done
  local istiod="$scratch_dir/values/istiod.yaml" ztunnel="$scratch_dir/values/ztunnel.yaml" gatekeeper="$scratch_dir/values/gatekeeper.yaml"
  printf 'resources:\n  requests:\n    cpu: 100m\n' >"$istiod"
  printf 'resources:\n  requests:\n    cpu: 50m\n' >"$ztunnel"
  printf 'controllerManager:\n  resources:\n    requests:\n      cpu: 25m\naudit:\n  resources:\n    requests:\n      cpu: 25m\n' >"$gatekeeper"
  sed -i.bak -e "s#\"istio-cni\": \[#\"istiod\": [\"$istiod\"], \"ztunnel\": [\"$ztunnel\"], \"gatekeeper\": [\"$gatekeeper\"], \"istio-cni\": [#" "$env_file" && rm -f "$env_file.bak"
  grep -qF "\"istiod\": [\"$istiod\"], \"ztunnel\": [\"$ztunnel\"], \"gatekeeper\": [\"$gatekeeper\"]" "$env_file" || fail_setup "could not add the istiod values to $env_file: it names no istio-cni values to add them before"
  local prometheus="$scratch_dir/values/prometheus.yaml" loki="$scratch_dir/values/loki.yaml" tempo="$scratch_dir/values/tempo.yaml"
  sed -i.bak -e 's/"requests": { "cpu": "100m"/"requests": { "cpu": "50m"/' "$prometheus" && rm -f "$prometheus.bak"
  sed -i.bak -e 's/requests: { cpu: 100m,/requests: { cpu: 50m,/' "$loki" "$tempo" && rm -f "$loki.bak" "$tempo.bak"
  grep -qF '"requests": { "cpu": "50m"' "$prometheus" || fail_setup "could not lower the CPU request in $prometheus to 50m: the file names no request of 100m in the form the rewrite matches; update nightly.sh to match the file"
  grep -qF 'requests: { cpu: 50m,' "$loki" || fail_setup "could not lower the CPU request in $loki to 50m: the file names no request of 100m in the form the rewrite matches; update nightly.sh to match the file"
  grep -qF 'requests: { cpu: 50m,' "$tempo" || fail_setup "could not lower the CPU request in $tempo to 50m: the file names no request of 100m in the form the rewrite matches; update nightly.sh to match the file"
  rm -f "$scratch_dir"/secrets/*.enc.yaml

  local identity recipient
  identity="$("${age_keygen_cmd[@]}" | grep '^AGE-SECRET-KEY-')" || fail_setup "age-keygen did not produce an identity"
  recipient="$(printf '%s\n' "$identity" | "${age_keygen_cmd[@]}" -y)" || fail_setup "age-keygen -y could not derive the recipient"
  [ -n "$recipient" ] || fail_setup "age-keygen -y printed no recipient"
  echo "::add-mask::$identity"
  export SOPS_AGE_KEY="$identity"
  unset identity

  cat >"$scratch_dir/.sops.yaml" <<YAML
creation_rules:
  - path_regex: .*\.enc\.yaml\$
    encrypted_regex: '^(data|stringData)\$'
    age: $recipient
YAML

  local canary manifest
  canary="$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 32)"
  [ "${#canary}" -eq 32 ] || fail_setup "could not generate a canary value from /dev/urandom"
  manifest="apiVersion: v1
kind: Secret
metadata:
  name: kore-sops-canary
  labels:
    platform.kore.dev/secret-source: \"true\"
type: Opaque
stringData:
  canary: $canary"
  unset canary
  local target="$scratch_dir/secrets/sops-canary.enc.yaml"
  printf '%s\n' "$manifest" | "${sops_cmd[@]}" --encrypt --config "$scratch_dir/.sops.yaml" \
    --filename-override "$target" --input-type yaml --output-type yaml /dev/stdin >"$target" ||
    fail_setup "sops could not encrypt the generated secret $target to the ephemeral recipient"
  unset manifest
}

route_platform_zone() {
  [ "$host_os" = Linux ] || return 0
  local zone nameserver port
  read -r zone nameserver port < <("${node_cmd[@]}" -e '
    const env = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    const udp = (env.k3d?.ports ?? []).find((p) => p.protocol === "udp");
    if (udp && env.platform?.domain) console.log(env.platform.domain, udp.hostAddress, udp.hostPort);
  ' "$scratch_dir/environment.yaml")
  local step="route the platform DNS zone ${zone:-unknown} to the cluster's DNS on this host"
  printf '\n== %s\n' "$step" >&2
  if [ -z "${port:-}" ]; then
    echo "FAILED: $step: $scratch_dir/environment.yaml names no platform domain or no UDP port in k3d.ports for the platform DNS" >&2
    failed+=("$step")
    exit 1
  fi
  "${sudo_cmd[@]}" ip link del "$dns_link" 2>/dev/null || true
  if ! "${sudo_cmd[@]}" ip link add "$dns_link" type dummy; then
    echo "FAILED: $step: could not add the dummy link $dns_link; check that sudo runs without a password (sudo -n true) and that ip can add a dummy link (sudo ip link add $dns_link type dummy), then rerun" >&2
    failed+=("$step")
    exit 1
  fi
  dns_link_created=1
  if ! "${sudo_cmd[@]}" ip address add "$dns_link_address" dev "$dns_link" ||
    ! "${sudo_cmd[@]}" ip link set "$dns_link" up ||
    ! "${sudo_cmd[@]}" resolvectl dns "$dns_link" "$nameserver:$port" ||
    ! "${sudo_cmd[@]}" resolvectl domain "$dns_link" "~$zone" ||
    ! "${sudo_cmd[@]}" resolvectl default-route "$dns_link" no; then
    echo "FAILED: $step: systemd-resolved did not take the route for ~$zone to $nameserver:$port on $dns_link ($dns_link_address); check that systemd-resolved runs (resolvectl status) and serves /etc/resolv.conf through its stub, then rerun. kore dns install cannot help here: it writes macOS /etc/resolver files only" >&2
    failed+=("$step")
    exit 1
  fi
}

printf '\n== scratch environment %s: overlay, ephemeral age key, generated secrets\n' "$environment" >&2
create_scratch_overlay
route_platform_zone
export KORE_LIVE_ENVIRONMENT="$environment"

sample_memory
(
  while sleep "${KORE_NIGHTLY_MEM_INTERVAL:-5}"; do sample_memory; done
) &
sampler_pid=$!

if [ -n "${KORE_NIGHTLY_SUITES+set}" ]; then
  suites="$KORE_NIGHTLY_SUITES"
elif ! suites="$(bash -c "$discover_cmd")"; then
  echo "FAILED: suite discovery failed (see the error above); the night cannot prove anything without suites" >&2
  failed+=("suite discovery failed")
  exit 1
fi
destructive_suites=(test:live:signer test:live:lifecycle)
excluded_suites=(test:live:footprint test:live:golden-path-load test:live:golden-path-rollout test:live:golden-path-k3s-restart test:live:delivery-stage test:live:alert-delivery test:live:golden-path-signin test:live:golden-path-token test:live:backstage-delivery test:live:external-dns test:live:suborg-openbao test:live:canary test:live:argocd-registry-trust test:live:secrets-api)
suites_all="$suites"
for excluded in "${excluded_suites[@]}"; do
  if printf '%s\n' "$suites_all" | grep -qxF "$excluded"; then
    skipped+=("$excluded")
  fi
done
suites_all="$(printf '%s\n' "$suites_all" | grep -vxF -f <(printf '%s\n' "${excluded_suites[@]}"))"
suites="$(printf '%s\n' "$suites_all" | grep -E '^test:live:.' | grep -vxF -f <(printf '%s\n' "${destructive_suites[@]}"))"
for destructive in "${destructive_suites[@]}"; do
  suites="$suites"$'\n'"$(printf '%s\n' "$suites_all" | grep -xF "$destructive")"
done
if [ -z "${suites//[[:space:]]/}" ]; then
  echo "FAILED: found no test:live suites in tools/kore/package.json; a night with nothing to run must not pass" >&2
  failed+=("found no test:live suites")
  exit 1
fi

chart_lock="$work/platform-charts.lock.json"
template_lock="$work/template-images.lock.json"
if ! run_stage "fetch the newest main chart lock" "${kore_cmd[@]}" local fetch-lock --output "$chart_lock" --newest-on-main ||
  ! run_stage "fetch the released template lock" "${gh_cmd[@]}" release download --pattern template-images.lock.json --dir "$work"; then
  echo "local up needs both locks while platform-argocd-delivery is on: skipping local up and the suites" >&2
  exit 1
fi
locks=(--platform-chart-lock "$chart_lock" --platform-template-lock "$template_lock")
export KORE_PLATFORM_CHART_LOCK="$chart_lock" KORE_PLATFORM_TEMPLATE_LOCK="$template_lock"

run_stage "clean start: purge any old profile" "${kore_cmd[@]}" local down --environment "$environment" --prune --purge-data
if run_stage "clean local up" "${kore_cmd[@]}" local up --environment "$environment" "${locks[@]}" &&
  run_stage "platform status: every component ready" "${kore_cmd[@]}" platform status --environment "$environment" &&
  run_stage "second local up converges" "${kore_cmd[@]}" local up --environment "$environment" "${locks[@]}"; then
  while IFS= read -r suite; do
    [ -n "$suite" ] || continue
    run_stage "$suite" "${suite_cmd[@]}" "$suite"
  done <<<"$suites"
else
  echo "local up did not converge: skipping the suites" >&2
fi
