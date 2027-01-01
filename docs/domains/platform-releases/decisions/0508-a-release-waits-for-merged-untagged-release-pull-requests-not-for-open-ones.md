---
status: accepted
summary: The release gate waits for the push runs of each merged release pull request that has no tag yet. It does not wait for an open release pull request. It reads the list in every poll and reads all pages up to 10, and it refuses only past 10 pages.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0508: A release waits for merged untagged release pull requests, not for open ones

Source: [ci(release): the release gate reads integration-kore, integration-harness and check of the push run](https://github.com/corekraft/kore/issues/9786)

Refines: [A release waits for the push runs of its own commit, not for a second run of the integration tests](0493-a-release-waits-for-the-push-runs-of-its-own-commit-not-for-a-second-run-of-the-integration-tests.md)

## Context

An open release pull request has a test merge commit that GitHub makes. That commit has no push run. So a gate that waited for open release pull requests would never pass while one is open, and it would fail at its time limit.

On main, the gate reads no pull requests and checks only its own commit. Release-please can then tag a pending release merge commit whose push runs did not pass. So the gate must also wait for each merged untagged release pull request. Release-please tags only those pull requests.

A merged release pull request that has no tag yet carries the label `autorelease: pending`. A tagged one does not carry that label. Its merge commit is on main, and it has push runs.

## Decision

- The gate reads the closed pull requests of the release branch of this repository, against main, in every poll.
- The gate waits only for a merged pull request that carries the label `autorelease: pending`.
- The gate does not read an open pull request, and it does not check its merge commit.
- The gate does not check a merged pull request that lacks the label `autorelease: pending`.
- The gate reads all pages of 100 pull requests, from page 1, up to 10 pages. It reads the next page while a page holds 100 pull requests.
- The gate refuses only past 10 pages, when each of the 10 pages holds 100 pull requests. It then cannot read a merged untagged pull request on a later page, so it ends red.
- A page that fails to read counts as not read. The gate waits and retries, and it never passes.
- A red, cancelled or skipped job on the merge commit of a merged untagged release pull request names the way out. Red, cancelled and skipped all name the rerun of the run. If the job does not end with success after the rerun, the fault is real. A new commit does not clear that merge commit, so owner-main decides how to clear the pull request.

## Consequences

- An open release pull request no longer blocks a release.
- A merged untagged release pull request still blocks a release until its push runs pass.
- The time between a pass and the start of release-please is not promised. On 2027-01-01, in the 16 successful push runs of the release workflow on main, release-please started 1 to 140 seconds after the gate ended. The median was 8 seconds. GitHub schedules the job, so the gap can change.
- A release pull request that merges after the last read of the gate and before release-please reads the list can be tagged without a check of its merge commit. So a release pull request merges only while no push or dispatch run of release.yaml on main is active. This is a rule for the merger; no code enforces it.
- Removing the label `autorelease: pending` from a merged untagged release pull request is not a safe way out. Release-please tags only the pull requests that carry the label, so the pull request is never tagged.
- Release-please 17.6.0 then bases the next release pull request on the version in the manifest, which has no tag. No tag SHA matches that version. So the next release pull request counts every commit that the walk reads, up to the commit search depth. It bumps the version again, and the commits that an earlier release already shipped count in that bump. The skip therefore does not leave the next version right.

The source for these results is release-please 17.6.0:

- `build/src/manifest.js` line 611: `findMergedReleasePullRequests` skips a merged pull request that lacks the label.
- `build/src/manifest.js` lines 740 and 750: release-please relabels a pull request as tagged only after it creates its release.
- `build/src/manifest.js` line 224: release-please finds a release only when its tag matches the manifest version.
- `build/src/manifest.js` lines 317 and 324 to 338: with no release SHA, the commit list is not cut, and the manifest version is the base.
- `build/src/manifest.js` lines 1120 to 1129: `commitsAfterSha` returns every commit when the SHA is not found.
- `build/src/strategies/base.js` line 338: the next version is the bump of the base version over those commits.

## Ways back

Revert the change to `.github/scripts/wait-release-gate.sh` that this record adds. The gate then reads no pull requests. It checks only its own commit. Release-please can then tag a pending release merge commit whose push runs did not pass.
