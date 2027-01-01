#!/usr/bin/env bash
set -euo pipefail

timeout="${RELEASE_GATE_TIMEOUT_SECONDS:-3000}"
poll="${RELEASE_GATE_POLL_SECONDS:-180}"
repo="$GH_REPO"
sha="$SHA"
deadline=$(( $(date +%s) + timeout ))

one_line() {
  printf '%s' "$1" | tr '\n' ' ' | cut -c1-240
}

api_get() {
  local label="$1"
  local url="$2"
  local out err err_file status=0
  err_file="$(mktemp)"
  out="$(gh api "$url" 2>"$err_file")" || status=$?
  err="$(cat "$err_file")"
  rm -f "$err_file"
  if [ "$status" -ne 0 ]; then
    error_text="$label request failed (exit $status): $(one_line "$err")"
    return 1
  fi
  api_text="$out"
  return 0
}

check_json() {
  local label="$1"
  local text="$2"
  local err status=0
  err="$(jq empty 2>&1 >/dev/null <<<"$text")" || status=$?
  if [ "$status" -ne 0 ]; then
    error_text="$label answer is not valid JSON: $(one_line "$err")"
    return 1
  fi
  return 0
}

find_run() {
  local workflow="$1"
  local label="$2"
  local url="repos/$repo/actions/workflows/$workflow/runs?event=push&head_sha=$sha&per_page=100"
  api_get "$label" "$url" || return 1
  check_json "$label" "$api_text" || return 1
  local filter out status=0
  filter='
    if (type != "object") or ((.workflow_runs | type) != "array") then
      error("workflow_runs is not an array")
    else . end
    | [ .workflow_runs[]
        | if type != "object" then error("a workflow run is not an object") else . end
        | if (.head_sha | type) != "string" then error("a workflow run head_sha is not a string") else . end
        | if (.head_repository != null) and ((.head_repository | type) != "object") then error("a workflow run head_repository is not an object") else . end
        | if (.head_repository != null) and (.head_repository.full_name != null) and ((.head_repository.full_name | type) != "string") then error("a workflow run head_repository.full_name is not a string") else . end
        | if (.id | type) != "number" then error("a workflow run id is not a number") else . end
      ]
    | map(select(.head_sha == $sha))
    | map(select((.head_repository.full_name // "") == $repo))
    | sort_by(.id)
    | if length == 0 then "" else (last | .id | tostring) end
  '
  out="$(jq -er --arg sha "$sha" --arg repo "$repo" "$filter" 2>&1 <<<"$api_text")" || status=$?
  if [ "$status" -ne 0 ]; then
    error_text="$label answer is unreadable: $(one_line "$out")"
    return 1
  fi
  run_id="$out"
  return 0
}

fetch_jobs() {
  local label="$1"
  local run_id="$2"
  local url="repos/$repo/actions/runs/$run_id/jobs?per_page=100"
  api_get "$label" "$url" || return 1
  check_json "$label" "$api_text" || return 1
  local filter out status=0
  filter='
    if (type != "object") or ((.jobs | type) != "array") then
      error("jobs is not an array")
    else . end
    | .jobs
    | map(
        if type != "object" then error("a job is not an object") else . end
        | if ((.name | type) != "string") or ((.name | length) == 0) then error("a job name is not a non-empty string") else . end
        | if ((.status | type) != "string") or ((.status | length) == 0) then error("a job status is not a non-empty string") else . end
        | if (.conclusion != null) and ((.conclusion | type) != "string") then error("a job conclusion is not a string") else . end
        | if (.status == "completed") and (((.conclusion // "") | length) == 0) then error("a completed job has no conclusion") else . end
      )
  '
  out="$(jq -er "$filter" 2>&1 <<<"$api_text")" || status=$?
  if [ "$status" -ne 0 ]; then
    error_text="$label answer is unreadable: $(one_line "$out")"
    return 1
  fi
  jobs_text="$api_text"
  return 0
}

run_is_cancelled() {
  local jobs_json="$1"
  local out status=0
  out="$(jq -r 'any(.jobs[]; .conclusion == "cancelled")' 2>&1 <<<"$jobs_json")" || status=$?
  if [ "$status" -ne 0 ]; then
    error_text="jobs answer is unreadable: $(one_line "$out")"
    return 1
  fi
  [ "$out" = true ]
}

job_state() {
  local jobs_json="$1"
  local wanted="$2"
  local out status=0
  out="$(jq -r --arg job "$wanted" '
    (([.jobs[] | select(.name == $job)][0]) // null)
    | if . == null then "missing"
      else "\(.status) \(.conclusion // "")"
      end
  ' 2>&1 <<<"$jobs_json")" || status=$?
  if [ "$status" -ne 0 ]; then
    error_text="job $wanted answer is unreadable: $(one_line "$out")"
    return 1
  fi
  job_state_text="$out"
  return 0
}

waiting=()
failures=()

require_job() {
  local workflow="$1"
  local jobs_json="$2"
  local wanted="$3"
  local state status conclusion
  if ! job_state "$jobs_json" "$wanted"; then
    waiting+=("$error_text")
    return
  fi
  state="$job_state_text"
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
    if run_is_cancelled "$jobs_json"; then
      failures+=("cancelled $workflow|$wanted|$conclusion")
    elif [ "$conclusion" = skipped ]; then
      failures+=("skipped $workflow|$wanted")
    else
      failures+=("$workflow job $wanted concluded $conclusion")
    fi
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

integration_run_id=""
check_run_id=""

while :; do
  waiting=()
  failures=()

  if [ -z "$integration_run_id" ]; then
    if find_run integration.yml "integration.yml push run"; then
      integration_run_id="$run_id"
      if [ -z "$integration_run_id" ]; then
        waiting+=("integration.yml has no push run on $sha")
      fi
    else
      waiting+=("$error_text")
    fi
  fi

  if [ -n "$integration_run_id" ]; then
    if fetch_jobs "integration.yml jobs" "$integration_run_id"; then
      require_job integration.yml "$jobs_text" integration-kore
      require_job integration.yml "$jobs_text" integration-harness
    else
      waiting+=("$error_text")
    fi
  fi

  if [ -z "$check_run_id" ]; then
    if find_run check.yml "check.yml push run"; then
      check_run_id="$run_id"
      if [ -z "$check_run_id" ]; then
        waiting+=("check.yml has no push run on $sha")
      fi
    else
      waiting+=("$error_text")
    fi
  fi

  if [ -n "$check_run_id" ]; then
    if fetch_jobs "check.yml jobs" "$check_run_id"; then
      require_job check.yml "$jobs_text" check
    else
      waiting+=("$error_text")
    fi
  fi

  if [ "${#failures[@]}" -gt 0 ]; then
    for failure in "${failures[@]}"; do
      case "$failure" in
        "cancelled "*)
          rest="${failure#cancelled }"
          workflow="${rest%%|*}"
          rest="${rest#*|}"
          job="${rest%%|*}"
          conclusion="${rest#*|}"
          echo "::error::$workflow job $job concluded $conclusion in a cancelled run on commit $sha. The session that merges a batch cancels the push runs of each commit except the last one. If $sha is not the last commit of its batch, there is nothing to do: the release run of the last commit goes on. If $sha is the last one, rerun the cancelled run, then start release.yaml again." >&2
          ;;
        "skipped "*)
          rest="${failure#skipped }"
          workflow="${rest%%|*}"
          job="${rest#*|}"
          echo "::error::$workflow job $job was skipped on commit $sha. The release needs a job that ran. Open the push run and look for the cause. If a job before it failed, rerun the failed jobs of that run, then start release.yaml again. If a condition skipped the job, repair the condition in a new commit; the release run of that commit starts by itself." >&2
          ;;
        *)
          echo "::error::$failure on commit $sha. Get the job green on this commit, then start release.yaml again; a fix needs a new commit." >&2
          ;;
      esac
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
