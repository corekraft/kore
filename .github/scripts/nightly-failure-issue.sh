#!/usr/bin/env bash
set -euo pipefail

title="Nightly run is red"
legacy_title="Nightly integration tier is red"
repo="$GITHUB_REPOSITORY"
run_url="$GITHUB_SERVER_URL/$repo/actions/runs/$GITHUB_RUN_ID"

open=$(gh issue list --repo "$repo" --state open --search "in:title Nightly" --limit 100 \
  --json number,title --jq ".[] | select(.title == \"$title\" or .title == \"$legacy_title\") | .number")

if [ "$INTEGRATION_RESULT" = success ] && [ "$LIVE_RESULT" = success ]; then
  for number in $open; do
    gh issue close "$number" --repo "$repo" --reason completed \
      --comment "The nightly run is green in run $GITHUB_RUN_ID, the integration and the live job both: $run_url"
  done
  exit 0
fi

failing=()
if [ "$INTEGRATION_RESULT" = failure ]; then
  failing+=(integration)
fi
if [ "$LIVE_RESULT" = failure ]; then
  failing+=(live)
fi
if [ "${#failing[@]}" -eq 0 ]; then
  exit 0
fi

body="$RUNNER_TEMP/nightly-failure-body.md"

job_tests() {
  local name="$1" log="$RUNNER_TEMP/nightly-$1.log" job_id
  job_id=$(gh api "repos/$repo/actions/runs/$GITHUB_RUN_ID/jobs" \
    --jq ".jobs[] | select(.name == \"$name\") | .id" || true)
  : > "$log"
  if [ -n "$job_id" ]; then
    gh run view --job "$job_id" --repo "$repo" --log-failed > "$log" || true
  fi
  grep -E '[[:space:]](FAIL |FAILED: )' "$log" \
    | sed -E 's/^.*[[:space:]]FAIL +//; s/^.*[[:space:]]FAILED: /FAILED: /' \
    | sed -E $'s/\x1b\\[[0-9;]*[A-Za-z]//g' | tr '\t' ' ' | tr -d '\000-\010\013-\037\177' \
    | cut -c1-200 | sort -u | head -n 50 || true
}

{
  echo "The nightly run failed in run $GITHUB_RUN_ID: $run_url"
  for name in "${failing[@]}"; do
    tests=$(job_tests "$name")
    echo
    echo "Failing job: $name"
    if [ -n "$tests" ]; then
      runs=$(printf '%s\n' "$tests" | grep -oE '`+' || true)
      longest=$(printf '%s\n' "$runs" | awk '{ if (length($0) > m) m = length($0) } END { print m + 0 }')
      fence=$(printf '%*s' "$(( longest + 1 > 3 ? longest + 1 : 3 ))" '' | tr ' ' '`')
      echo "Named failures:"
      echo "${fence}text"
      printf '%s\n' "$tests"
      echo "$fence"
    else
      echo "No failing test is named in the log; open the run."
    fi
  done
  echo
  echo "Updated by each red nightly run; closed by the first run where both jobs are green."
} > "$body"

first=$(printf '%s\n' "$open" | head -n 1)
if [ -n "$first" ]; then
  gh issue edit "$first" --repo "$repo" --title "$title" --body-file "$body"
else
  gh issue create --repo "$repo" --title "$title" --label ready-for-agent --body-file "$body"
fi
