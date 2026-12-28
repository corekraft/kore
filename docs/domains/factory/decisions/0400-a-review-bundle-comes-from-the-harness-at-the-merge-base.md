---
status: accepted
summary: A review's bundle is built from the harness at the merge base of the head and main, in a scratch checkout, so no head is judged by its own harness code.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0400: A review's bundle comes from the harness at the merge base

Source: [one command builds the harness bundle for a head, and the posted review shows which bundle made it](https://github.com/corekraft/kore/issues/8923)

Refines: [The harness bundle is a build output, not a committed file](0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md). The bundle stays a build output; for a review, it is now built from the merge base's harness rather than the worktree's own, so that a head is never judged by the code it changes.

## Context

A worktree's harness bundle was built from that worktree's own harness. A head that changed `tools/harness` was therefore reviewed by code it had just changed, and the review could pass a change against its own rules.

## Decision

`harness bundle build --worktree <path>` builds the bundle from the harness at the merge base of the head and main, in a scratch checkout that it removes after the build. The bundle commit it prints is that merge base. A head that changes `.claude`, `.mcp.json`, or a folder that a `.claude` symlink points to (such as `skills`) is refused and held for owner-main. A head that changes `AGENTS.md` or `CLAUDE.md` is not refused; the build prints one line that the Reviewer reads the rules of the head.

## Consequences

- A head that changes the harness is reviewed by main's harness, so no change is judged by its own code.
- The Reviewer's own definitions, including the skills that `.claude` links to, cannot be changed by the head under review, because such a head is held.
- `session spawn` does not yet take this bundle for a head that changes `tools/harness`; until its Reviewer check is on main, that head is refused. With the flag off, the refusal is for a bundle from `harness bundle build`; see the refinement below.

## Refinement, dated 2026-12-24

This refines the consequence about `session spawn` above:

> session spawn takes this bundle for a head that changes tools/harness while the flag spawn-bundle-merge-base is on; while it is off, spawn refuses that head.

With the flag off, that refusal is for a bundle from `harness bundle build`. A bundle from `mise run harness-build` on that head passes, because it is built from the head's own sources.

With the flag on, three more points hold. With the flag off, main's check runs and none of them applies.

- Writers are compared with the merge base too, as a Reviewer is. Reason: main compares the bundle with HEAD, so every head that changes tools/harness would be refused, though its bundle is the harness that main reviews.
- The warning that the bundle is not current with origin/main is not printed. Reason: origin/main can move on without the head changing the harness, so the warning would ask for a rebuild that the head does not need.
- spawn holds a Reviewer whose head changes `.claude`, `.mcp.json`, or a folder behind a `.claude` symlink. Reason: the Reviewer reads its own definitions from the head's worktree, so the bundle alone cannot keep the review on main's rules.
