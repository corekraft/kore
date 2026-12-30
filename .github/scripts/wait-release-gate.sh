#!/usr/bin/env bash
set -euo pipefail

timeout="${RELEASE_GATE_TIMEOUT_SECONDS:-2100}"
poll="${RELEASE_GATE_POLL_SECONDS:-15}"
repo="$GH_REPO"
sha="$SHA"
deadline=$(( $(date +%s) + timeout ))

find_run() {
  local workflow="$1"
  gh api "repos/$repo/actions/workflows/$workflow/runs?event=push&head_sha=$sha&per_page=100" \
    | jq -r --arg sha "$sha" --arg repo "$repo" '
      [(.workflow_runs // [])[]
       | select(.head_sha == $sha)
       | select((.head_repository.full_name // "") == $repo)]
      | sort_by(.id)
      | last
      | .id // empty'
}

job_state() {
  local jobs_json="$1"
  local wanted="$2"
  jq -r --arg job "$wanted" '
    (([.jobs[] | select(.name == $job)][0]) // null)
    | if . == null then "missing"
      else "\(.status) \(.conclusion // "")"
      end
  ' <<<"$jobs_json"
}

waiting=()
failures=()

require_job() {
  local workflow="$1"
  local jobs_json="$2"
  local wanted="$3"
  local state status conclusion
  state="$(job_state "$jobs_json" "$wanted")"
  if [ "$state" = missing ]; then
    waiting+=("$workflow job $wanted is missing")
    return
  fi
  status="${state%% *}"
  conclusion="${state#* }"
  if [ "$status" != completed ]; then
    waiting+=("$workflow job $wanted is still $status")
    return
  fi
  if [ "$conclusion" != success ]; then
    failures+=("$workflow job $wanted concluded $conclusion")
  fi
}

join_by() {
  local delimiter="$1"
  shift
  local joined="" item
  for item in "$@"; do
    if [ -n "$joined" ]; then
      joined+="$delimiter"
    fi
    joined+="$item"
  done
  printf '%s' "$joined"
}

while :; do
  waiting=()
  failures=()

  integration_run="$(find_run integration.yml)"
  if [ -z "$integration_run" ]; then
    waiting+=("integration.yml has no push run on $sha")
  else
    integration_jobs="$(gh api "repos/$repo/actions/runs/$integration_run/jobs?per_page=100")"
    require_job integration.yml "$integration_jobs" integration-kore
    require_job integration.yml "$integration_jobs" integration-harness
  fi

  check_run="$(find_run check.yml)"
  if [ -z "$check_run" ]; then
    waiting+=("check.yml has no push run on $sha")
  else
    check_jobs="$(gh api "repos/$repo/actions/runs/$check_run/jobs?per_page=100")"
    require_job check.yml "$check_jobs" check
  fi

  if [ "${#failures[@]}" -gt 0 ]; then
    for failure in "${failures[@]}"; do
      echo "::error::$failure on commit $sha. Open the job in the push run, fix what failed, and push the commit again." >&2
    done
    exit 1
  fi

  if [ "${#waiting[@]}" -eq 0 ]; then
    echo "Commit $sha passed integration.yml integration-kore, integration.yml integration-harness and check.yml check."
    exit 0
  fi

  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::The release gate timed out after $timeout seconds on commit $sha: $(join_by '; ' "${waiting[@]}"). Inspect the push runs of integration.yml and check.yml on $sha, fix what blocks them, or rerun the release." >&2
    exit 1
  fi

  sleep "$poll"
done
