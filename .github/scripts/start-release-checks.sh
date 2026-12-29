set -euo pipefail

branch="release-please--branches--main"
workflows=(check.yml integration.yml)

pulls="$(gh pr list --head "$branch" --state open --json number,title,url,headRefOid,isCrossRepository | jq '[.[] | select(.isCrossRepository == false)]')"
count="$(jq 'length' <<<"$pulls")"
case "$count" in
  0)
    echo "No open release pull request from $branch: no checks to start."
    exit 0
    ;;
  1) ;;
  *)
    listed="$(jq -r '[.[] | "#\(.number) \(.title) \(.url)"] | join("; ")' <<<"$pulls")"
    echo "::error::$count open pull requests come from $branch: $listed. release-please keeps one. Close the extra ones, so one release pull request gets the checks." >&2
    exit 1
    ;;
esac
head="$(jq -r '.[0].headRefOid' <<<"$pulls")"
echo "The open release pull request is at $head."

for workflow in "${workflows[@]}"; do
  for status in queued in_progress; do
    gh api --paginate "repos/$GH_REPO/actions/workflows/$workflow/runs?branch=$branch&status=$status&per_page=100" \
      | jq -r --arg head "$head" --arg repo "$GH_REPO" '.workflow_runs[] | select(.head_sha != $head and .head_repository.full_name == $repo) | .id' \
      | while read -r run; do
          echo "Cancel run $run of $workflow: an older head of the release pull request is replaced by $head."
          if ! gh run cancel "$run" </dev/null; then
            echo "::warning::gh run cancel refused run $run of $workflow. The run may still run beside the checks of $head; cancel it by hand if it does."
          fi
        done
  done
done

for workflow in "${workflows[@]}"; do
  started="$(gh api "repos/$GH_REPO/actions/workflows/$workflow/runs?event=workflow_dispatch&branch=$branch&head_sha=$head" | jq '.total_count')"
  if [ "$started" -gt 0 ]; then
    echo "$workflow already runs on $head: no new run."
    continue
  fi
  gh workflow run "$workflow" --ref "$branch"
  echo "Started $workflow on $branch at $head."
done
