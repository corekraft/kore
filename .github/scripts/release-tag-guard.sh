#!/usr/bin/env bash
set -euo pipefail

repo="$GITHUB_REPOSITORY"

tags=$(gh api --paginate "repos/$repo/git/matching-refs/tags/v" --jq '.[].ref' \
  | sed -n -E 's#^refs/tags/(v[0-9]+\.[0-9]+\.[0-9]+)$#\1#p' \
  | sort -V -r \
  | sed -n '1,5p')

for tag in $tags; do
  runs=$(gh run list --repo "$repo" --workflow release.yaml --branch "$tag" \
    --limit 1 --json databaseId --jq 'length')
  if [ "$runs" != "0" ]; then
    continue
  fi
  echo "would dispatch: $tag"
  if [ "${RELEASE_TAG_GUARD:-}" != "on" ]; then
    exit 0
  fi
  if ! gh workflow run release.yaml --repo "$repo" --ref "refs/tags/$tag"; then
    echo "The guard could not start the run of release.yaml at tag $tag. Start it by hand with: gh workflow run release.yaml --ref refs/tags/$tag" >&2
    exit 1
  fi
  exit 0
done

echo "would dispatch: none"
