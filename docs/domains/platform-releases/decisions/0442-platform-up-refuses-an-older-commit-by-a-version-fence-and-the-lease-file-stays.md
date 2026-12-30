---
status: accepted
summary: kore platform up compares its commit with a version record in the cluster and refuses a commit that does not contain the recorded one, behind a flag that is off, a deliberate rollback passes with a record-reset marker, and the hand-made lease file for kore-nonprod stays because the fence does not stop a paused run.
date: 2026-12-30
last-verified: 2026-12-27
---

# ADR 0442: platform up refuses an older commit by a version fence, and the lease file stays

Refines: [Worktrees sharing a cluster share its locks, tags and forward](../../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md), whose lock guards one host only.

## Status

Accepted. owner-main decided on 2026-12-24 that the lease file stays, on [the decision on the lease file](https://github.com/corekraft/kore/issues/6612). The code of the version fence is on `main`. Its flag `platform-up-version-fence` is off in each environment.

## Context

The principle [Every operation is safe to retry](../../../principles/safety/every-operation-is-safe-to-retry.md) says that a retry never undoes a newer change. It also says that any agent can continue an operation from any machine. A run of `kore platform up` from an older checkout can undo a newer run. The environment lock is a file on one host, so two machines can change one environment at the same time. Live runs on kore-nonprod use a lease file that a person or an agent makes by hand.

The ticket is [Decide how an environment refuses kore platform up from an older version or a second machine](https://github.com/corekraft/kore/issues/5831).

## Decision

### The version fence

The fence is behind the flag `platform-up-version-fence`.

- The environment records its version in the cluster. A run compares its commit with that record.
- At its start, the fence refuses a run from a commit that does not contain the recorded commit.
- At its end, the fence refuses the final write of the record when the record changed, appeared or went away after the start.

The start check and the final-write refusal apply to nonprod and prod only. On another environment, such as local, the flag prints that the check did not run and `platform up` goes on.

### A deliberate rollback

A rollback stays as [Rollback goes through the release owner and host maintenance never drains](0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md) says. A revert that is a new commit on top of the recorded commit contains it, so the fence does not refuse that run.

A deliberate run from a commit that does not contain the recorded commit passes with a record-reset marker. The release owner makes a git change in the file `infra/environments/<name>/record-reset.yaml`. The file has three keys:

- `by`
- `reason`
- `recordedCommit`

`recordedCommit` is the full 40-character commit id that the version record holds. The run then writes the record at generation plus one.

### Runs from two machines

The fence does not stop a run that read the record, paused, and then changes the cluster. The refusal of the final write does not undo the changes that the run already made.

So the fence does not replace the lease file. The hand-made lease file for live runs on kore-nonprod stays. Nobody builds a start claim now, because a claim only moves the gap to the person who clears a stuck claim.

### Before the flag goes on

- owner-main's condition is a local run of two runs that race, as the ticket gives it. The ticket is [Decide how an environment refuses kore platform up from an older version or a second machine](https://github.com/corekraft/kore/issues/5831).
- This record changes that condition. On local, the fence reads no record at the start and refuses no stale final write. The fence checks only nonprod and prod.
- A local run shows only that `platform up` goes on with the flag on. It shows no fence refusal.
- The proof that replaces the condition is open for owner-main. The ticket to correct is [proof(platform): the version fence refuses the final write of a paused older run on the local platform](https://github.com/corekraft/kore/issues/9455).
- The step that resets the record is in writing.
- owner-main says yes to the flag.

## Refusals

- With the flag `platform-up-version-fence` on, a cluster that does not answer stops the run. The error names the context, the kubectl failure and the fix.
- A missing record stops the run on an environment that already holds kore-owned releases. The error names the environment and the record-reset step.
- A fresh environment with no record and no kore-owned releases goes on. Its note says that the first record comes with the write of the next stage.
- The start refusal names the checkout commit, the recorded commit, the environment and the fetch fix.

## When to examine it again

- At the first timer or second machine that runs the command on kore-nonprod or kore-prod without a person.
- A later decision, after a live proof, is necessary to remove the lease file.

## Consequences

- While the flag is off, the fence refuses no run.
- A person or an agent still makes the lease file by hand for each live run on kore-nonprod.
