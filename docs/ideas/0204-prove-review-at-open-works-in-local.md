---
summary: review-at-open starts the principles review and posts a verdict on five pull requests in local
hypothesis: With review-at-open on in local, pr open starts the principles review on each pull request it opens, and the review posts a verdict.
expected-outcome: Five pull requests opened with the flag on each have a review log that shows a posted verdict at the pull request's head at open.
measurement: Count the pull requests whose review log shows a posted verdict and whose review comment is on the pull request, across the proof worktrees; five are required.
safety-pattern: feature-flagged
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4563
---

# Idea 0204: Prove review-at-open works in local

This idea is the live proof for [Prove review-at-open in local and turn it on](https://github.com/corekraft/kore/issues/4367). The ticket stays open until the flag is on in main.
