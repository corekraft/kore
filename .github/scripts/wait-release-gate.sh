#!/usr/bin/env bash
set -euo pipefail

timeout="${RELEASE_GATE_TIMEOUT_SECONDS:-3000}"
poll="${RELEASE_GATE_POLL_SECONDS:-180}"
repo="$GH_REPO"
sha="$SHA"
release_branch=release-please--branches--main
pending_label="autorelease: pending"
deadline=$(( $(date +%s) + timeout ))

declare -A run_ids=()
declare -A finished=()
pending_lines=()
pull_number=""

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
  local commit="$2"
  local label="$3"
  local url="repos/$repo/actions/workflows/$workflow/runs?event=push&head_sha=$commit&per_page=100"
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
  out="$(jq -er --arg sha "$commit" --arg repo "$repo" "$filter" 2>&1 <<<"$api_text")" || status=$?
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

overlay="${RELEASE_GATE_OVERLAY:-$(dirname "${BASH_SOURCE[0]}")/../../infra/environments/local/environment.yaml}"

read_group_run_flag() {
  local out status=0
  out="$(jq -r '
    if (.features | type) != "object" then error("features is not an object") else . end
    | (.features["main-group-run"] // false)
    | if type == "boolean" then (if . then "on" else "off" end)
      else error("main-group-run is not true or false") end
  ' "$overlay" 2>&1)" || status=$?
  if [ "$status" -eq 0 ] && [ -z "$out" ]; then
    out="the file holds no JSON value"
    status=1
  fi
  if [ "$status" -ne 0 ]; then
    error_text="The release gate cannot read the flag main-group-run in $overlay: $(one_line "$out"). Fix that file, then start release.yaml again."
    return 1
  fi
  group_run_text="$out"
}

if ! read_group_run_flag; then
  echo "::error::$error_text" >&2
  exit 1
fi

group_run=0
gate_runs="the push runs of integration.yml and check.yml"
gate_runs_fix="fix what blocks them"
gate_runs_done="When both runs end with success"
gate_passed="integration.yml integration-kore, integration.yml integration-harness and check.yml check"
if [ "$group_run_text" = on ]; then
  group_run=1
  gate_runs="the group run of main-suite.yml"
  gate_runs_fix="fix what blocks it"
  gate_runs_done="When the group run ends with success"
  gate_passed="main-suite.yml group-run"
fi
no_group_run_advice="No workflow starts a group run for one commit yet, so main-group-run must stay off until one does. Set features.main-group-run to false in infra/environments/local/environment.yaml in a new commit on main."

waiting=()
failures=()
timeout_advice=()
own_waiting=0
own_advice="Inspect $gate_runs on $sha, $gate_runs_fix, or rerun the release."

add_advice() {
  local text="$1" item
  for item in "${timeout_advice[@]:-}"; do
    if [ "$item" = "$text" ]; then
      return 0
    fi
  done
  timeout_advice+=("$text")
}

wait_on() {
  local scope="$1"
  local commit="$2"
  local text="$3"
  waiting+=("$scope$text")
  if [ -z "$scope" ]; then
    own_waiting=1
    add_advice "$own_advice"
  else
    add_advice "Inspect $gate_runs on $commit. If a run failed or was cancelled, rerun it. $gate_runs_done, start release.yaml again."
  fi
}

record_failure() {
  local commit="$1"
  local scope="$2"
  local subject="$3"
  local job="$4"
  local conclusion="$5"
  local jobs_json="$6"
  local run_id="$7"
  if [ -n "$scope" ]; then
    failures+=("$scope$subject job $job concluded $conclusion. To continue, rerun the failed or cancelled jobs of run $run_id, then start release.yaml again. If the job does not end with success after the rerun, the fault is real. A new commit does not clear merge commit $commit. Owner-main decides how to clear pull request #$pull_number; do not change its label.")
  elif run_is_cancelled "$jobs_json" && [ "$group_run" = 1 ]; then
    failures+=("$subject job $job concluded $conclusion in a cancelled run on commit $commit. Rerun the cancelled run, then start release.yaml again. A group run on a later commit does not count.")
  elif run_is_cancelled "$jobs_json"; then
    failures+=("$scope$subject job $job concluded $conclusion in a cancelled run on commit $commit. The session that merges a batch cancels the push runs of each commit except the last one. If $commit is not the last commit of its batch, there is nothing to do: the release run of the last commit goes on. If $commit is the last one, rerun the cancelled run, then start release.yaml again.")
  elif [ "$conclusion" = skipped ]; then
    failures+=("$scope$subject job $job was skipped on commit $commit. The release needs a job that ran. Open the push run and look for the cause. If a job before it failed, rerun the failed jobs of that run, then start release.yaml again. If a condition skipped the job, repair the condition in a new commit; the release run of that commit starts by itself.")
  else
    failures+=("$subject job $job concluded $conclusion on commit $commit. Get the job green on this commit, then start release.yaml again; a fix needs a new commit.")
  fi
}

check_commit() {
  local commit="$1"
  local scope="$2"
  if [ "$group_run" = 1 ]; then
    check_workflow "$commit" "$scope" main-suite.yml group-run
  else
    check_workflow "$commit" "$scope" integration.yml integration-kore integration-harness
    check_workflow "$commit" "$scope" check.yml check
  fi
}

check_workflow() {
  local commit="$1"
  local scope="$2"
  local workflow="$3"
  shift 3
  local key="$workflow $commit"
  local run_id subject jobs_json all_ok=1 job state status conclusion

  if [ -z "${run_ids[$key]:-}" ]; then
    if ! find_run "$workflow" "$commit" "$workflow push run"; then
      wait_on "$scope" "$commit" "$error_text"
      return
    fi
    if [ -z "$run_id" ]; then
      if [ -z "$scope" ]; then
        if [ "$group_run" = 1 ]; then
          waiting+=("$workflow has no push run on $commit")
          own_waiting=1
          add_advice "$no_group_run_advice"
        else
          wait_on "" "$commit" "$workflow has no push run on $commit"
        fi
      else
        waiting+=("${scope}$workflow has no push run on $commit")
        if [ "$group_run" = 1 ]; then
          add_advice "$no_group_run_advice"
        else
          add_advice "If $commit has no push run, a new release run does not clear it. Wait for its push run on main to end with success, then start release.yaml again, or ask owner-main how to clear release pull request #$pull_number."
        fi
      fi
      return
    fi
    run_ids[$key]="$run_id"
  fi
  run_id="${run_ids[$key]}"

  if [ -n "${finished[$run_id]:-}" ]; then
    return
  fi

  if [ -z "$scope" ]; then
    subject="$workflow"
  else
    subject="$workflow run $run_id"
  fi

  if ! fetch_jobs "$subject jobs" "$run_id"; then
    wait_on "$scope" "$commit" "$error_text"
    return
  fi
  jobs_json="$jobs_text"

  for job in "$@"; do
    if ! job_state "$jobs_json" "$job"; then
      wait_on "$scope" "$commit" "$error_text"
      all_ok=0
      continue
    fi
    state="$job_state_text"
    if [ "$state" = missing ]; then
      wait_on "$scope" "$commit" "$subject job $job is missing"
      all_ok=0
      continue
    fi
    status="${state%% *}"
    conclusion="${state#* }"
    if [ "$status" != completed ]; then
      wait_on "$scope" "$commit" "$subject job $job is still $status"
      all_ok=0
      continue
    fi
    if [ "$conclusion" != success ]; then
      record_failure "$commit" "$scope" "$subject" "$job" "$conclusion" "$jobs_json" "$run_id"
      all_ok=0
    fi
  done

  if [ "$all_ok" = 1 ]; then
    finished[$run_id]=1
  fi
}

pulls_per_page=100
pulls_page_limit=10

read_pulls_page() {
  local page="$1" filter out count_out status=0
  api_get "merged untagged release pull requests list" "repos/$repo/pulls?state=closed&base=main&head=${repo%%/*}:$release_branch&per_page=$pulls_per_page&page=$page" || return 1
  check_json "merged untagged release pull requests list" "$api_text" || return 1
  count_out="$(jq -e 'length' 2>&1 <<<"$api_text")" || status=$?
  if [ "$status" -ne 0 ]; then
    error_text="merged untagged release pull requests list page $page answer is unreadable: it is empty or has no length, so the page counts as not read and the gate reads it again in the next poll"
    return 1
  fi
  page_count="$count_out"
  filter='
    if type != "array" then error("the answer is not an array") else . end
    | map(
        if type != "object" then error("a pull request is not an object") else . end
        | if (.number | type) != "number" then error("a pull request number is not a number") else . end
        | if (.head | type) != "object" then error("a pull request head is not an object") else . end
        | if (.head.ref | type) != "string" then error("a pull request head ref is not a string") else . end
        | if (.merge_commit_sha != null) and ((.merge_commit_sha | type) != "string") then error("a pull request merge_commit_sha is not a string or null") else . end
      )
    | map(select((.head.ref == $branch) and ((.head.repo.full_name? // "") == $repo)))
    | map(select((.merged_at != null) and any(.labels[]; .name == $label)))
    | sort_by(.number)
    | .[]
    | "\(.number)\t\(.merge_commit_sha // "null")"
  '
  out="$(jq -r --arg branch "$release_branch" --arg repo "$repo" --arg label "$pending_label" "$filter" 2>&1 <<<"$api_text")" || status=$?
  if [ "$status" -ne 0 ]; then
    error_text="merged untagged release pull requests list answer is unreadable: $(one_line "$out")"
    return 1
  fi
  page_lines="$out"
  return 0
}

read_pending_pulls() {
  local page=1 line lines=()
  while :; do
    read_pulls_page "$page" || return 1
    while IFS= read -r line; do
      if [ -n "$line" ]; then
        lines+=("$line")
      fi
    done <<<"$page_lines"
    if [ "$page_count" -lt "$pulls_per_page" ]; then
      break
    fi
    if [ "$page" -ge "$pulls_page_limit" ]; then
      error_text="The merged untagged release pull requests list of $release_branch holds 10 full pages of 100 items, which is the page limit of the release gate. A merged untagged release pull request on page 11 or later cannot be read, so the gate refuses rather than read none. Raise the page limit in .github/scripts/wait-release-gate.sh, then start release.yaml again."
      failures+=("$error_text")
      return 1
    fi
    page=$((page + 1))
  done
  pending_lines=("${lines[@]}")
  return 0
}

pending_has_commit() {
  local wanted="$1" line commit
  for line in "${pending_lines[@]}"; do
    IFS=$'\t' read -r _ commit <<<"$line"
    if [ "$commit" = "$wanted" ]; then
      return 0
    fi
  done
  return 1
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
  timeout_advice=()
  own_waiting=0
  pending_lines=()

  pending_error=""
  if ! read_pending_pulls; then
    pending_error="$error_text"
  fi

  own_checked=1
  if pending_has_commit "$sha"; then
    own_checked=0
  else
    check_commit "$sha" ""
  fi

  if [ -n "$pending_error" ]; then
    waiting+=("$pending_error")
    add_advice "Inspect the request repos/$repo/pulls?state=closed&base=main&head=${repo%%/*}:$release_branch, which lists the merged untagged release pull requests."
  fi

  for line in "${pending_lines[@]}"; do
    IFS=$'\t' read -r number commit <<<"$line"
    if ! [[ "$commit" =~ ^[0-9a-f]{40}$ ]]; then
      waiting+=("release pull request #$number has no readable merge commit: merge_commit_sha is $commit. Rerun the release once GitHub sets it")
      add_advice "Inspect release pull request #$number, whose merge commit the gate cannot read."
      continue
    fi
    scope="release pull request #$number merge commit $commit: "
    pull_number="$number"
    check_commit "$commit" "$scope"
  done

  if [ "${#failures[@]}" -gt 0 ]; then
    for failure in "${failures[@]}"; do
      echo "::error::$failure" >&2
    done
    exit 1
  fi

  if [ "${#waiting[@]}" -eq 0 ]; then
    if [ "$own_checked" = 1 ]; then
      echo "Commit $sha passed $gate_passed."
    fi
    for line in "${pending_lines[@]}"; do
      IFS=$'\t' read -r number commit <<<"$line"
      echo "Release pull request #$number merge commit $commit passed $gate_passed."
    done
    exit 0
  fi

  if [ "$(date +%s)" -ge "$deadline" ]; then
    own_target=""
    if [ "$own_waiting" = 1 ]; then
      own_target=" on commit $sha"
    fi
    echo "::error::The release gate timed out after $timeout seconds$own_target: $(join_by '; ' "${waiting[@]}"). $(join_by ' ' "${timeout_advice[@]}")" >&2
    exit 1
  fi

  sleep "$poll"
done
