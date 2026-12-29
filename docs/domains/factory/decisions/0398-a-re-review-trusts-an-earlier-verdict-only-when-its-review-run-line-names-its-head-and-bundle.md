---
status: accepted
summary: A verdict that review run posts ends with a review-run line that names the worktree branch, its full HEAD and the bundle commit; a verdict that review post posts has none. A re-review reads only the change since an earlier verdict whose line names its head and whose bundle equals tools/harness at the merge base, and the whole difference otherwise.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0398: A re-review trusts an earlier verdict only when its review-run line names its head and bundle

Source: [one command builds the harness bundle for a head, and the posted review shows which bundle made it](https://github.com/corekraft/kore/issues/8923)

## Context

A verdict posted by review run did not say which worktree or which harness bundle made it. A re-review took the newest verdict on another head as its start and read only the change since that head. A verdict made from a worktree whose bundle was not main's harness could therefore steer a re-review. A good run could not replace a bad one either: a second run with the same verdict text posted nothing.

The re-review reads an earlier verdict only among the comments of the reviewers the run names, so a verdict from any other account is never its start. Other readers of markers follow [A marker counts only from a known account](0220-a-marker-counts-only-from-known-accounts.md). This record adds the bundle to what a verdict carries.

Owner-main ruled on the ticket that the change works at once, with no flag, and that a verdict without the line passes the merge gate while that gate's flag is off.

## Decision

1. A verdict that `review run` posts ends with a review-run line, `review-run: worktree <branch> at <full HEAD>, bundle <full commit>`. The tool writes it. The line does not begin with `principles-review:`, so the verdict readers do not take it for a verdict. A verdict that `review post` posts has no line.
2. A re-review reads only the change since an earlier verdict when that verdict was posted by a reviewer the run names, its line names the earlier head, and its bundle equals `tools/harness` at the merge base of that head and main. Otherwise it reads the whole difference against main.
3. `review run` posts again when the same verdict carries another line. A `review post` with no line posts nothing when the same verdict is already on the head with its line, so a plain `review post` cannot repeat a `review run`.

## Consequences

- A verdict posted before this change has no line. A re-review after it reads the whole difference once.
- The line shows which bundle ran the review. It does not prove that bundle ran, since a person or an agent can copy the line by hand.
- The merge gate does not read the line in this record. Its check is a later change behind a flag that is off until its own request.
