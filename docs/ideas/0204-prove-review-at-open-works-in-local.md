---
summary: review-at-open starts the principles review and posts a verdict on five pull requests in local
hypothesis: With review-at-open on in local, pr open starts the principles review on each pull request it opens, and the review posts a verdict.
expected-outcome: Five pull requests opened with the flag on each have a review log that shows a posted verdict at the pull request's head at open.
measurement: Count the pull requests whose review log shows a posted verdict and whose review comment is on the pull request, across the proof worktrees; five are required.
safety-pattern: feature-flagged
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4563
outcome: confirmed
---

# Idea 0204: Prove review-at-open works in local

This idea is the live proof for [Prove review-at-open in local and turn it on](https://github.com/corekraft/kore/issues/4367). The ticket stays open until the flag is on in main.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: review-at-open
- Environment: local
- Build: 446c48183fd3b2c36bfcd2215b46a3a167529f40
- Wiring: review-at-open off; features sha256:cb70f83a9c1dfb0eee381c651ba49c00a17e19ceef7f9e8ba1c3eabec50bd453
- Path: tools/harness/src/cli/pr-open-review.ts
- Evidence: Host MacBookPro.lan, 2026-12-10; flag edit review-at-open false to true in the local overlay of each proof worktree, never committed; each pull request with its head at open and review comment: https://github.com/corekraft/kore/pull/4497 fe426228 https://github.com/corekraft/kore/pull/4497#issuecomment-7582606505; https://github.com/corekraft/kore/pull/4524 9df2cba5 https://github.com/corekraft/kore/pull/4524#issuecomment-7584831595; https://github.com/corekraft/kore/pull/4530 0f996144 https://github.com/corekraft/kore/pull/4530#issuecomment-7585216191; https://github.com/corekraft/kore/pull/4534 f5e7c977 https://github.com/corekraft/kore/pull/4534#issuecomment-7585399010; https://github.com/corekraft/kore/pull/4542 f69c5c0d https://github.com/corekraft/kore/pull/4542#issuecomment-7586242949
- Recorded: 2026-12-10

Five pull requests opened with review-at-open on in a linked proof worktree each posted a principles-review verdict for the head at open. [pr evidence refuses a file path as --test and names the command form](https://github.com/corekraft/kore/pull/4497): 2 violations. [Build the harness bundle in the merge-base checkout before the proof tests](https://github.com/corekraft/kore/pull/4524): no violations. [Print sessions and agent-minutes per merged change behind light-path](https://github.com/corekraft/kore/pull/4530): 1 violation. [Warn on an undeclared flag name in a pr open body](https://github.com/corekraft/kore/pull/4534): no violations. [Skip the harness install and build at a merge base with no harness lock file](https://github.com/corekraft/kore/pull/4542): 1 violation.

One more pull request opened this way did not finish and is not counted: [Say when the Safety pattern line is present but not last](https://github.com/corekraft/kore/pull/4494). The proof then used a throwaway clone, and its reviewer stopped at the folder trust prompt, so no verdict was posted at open.

Supporting observations only, not counted, because a writer worktree held a hand edit of the flag: [Write a pattern override line into the pr open body](https://github.com/corekraft/kore/pull/4456) and [Refuse a pr open pattern that differs from the ticket's](https://github.com/corekraft/kore/pull/4467) each showed a finished review.
