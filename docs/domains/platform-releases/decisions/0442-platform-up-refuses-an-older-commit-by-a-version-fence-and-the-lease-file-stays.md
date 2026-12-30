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

The principle [Every operation is safe to retry](../../../principles/safety/every-operation-is-safe-to-retry.md) says that a retry never undoes a newer change, and that any agent can continue an operation from any machine. A run of `kore platform up` from an older checkout can undo a newer run. The environment lock is a file on one host, so two machines can change one environment at the same time. Live runs on kore-nonprod use a lease file that a person or an agent makes by hand.

The ticket is [Decide how an environment refuses kore platform up from an older version or a second machine](https://github.com/corekraft/kore/issues/5831).

## Decision

### The version fence

The fence is behind the flag `platform-up-version-fence`.

- The environment records its version in the cluster. A run compares its commit with that record.
- At its start, the fence refuses a run from a commit that does not contain the recorded commit.
- At its end, the fence refuses the final write of the record when the record changed, appeared or went away after the start.

### A deliberate rollback

A rollback stays as [Rollback goes through the release owner and host maintenance never drains](0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md) says. A revert that is a new commit on top of the recorded commit contains it, so the fence does not refuse that run.

A deliberate run from a commit that does not contain the recorded commit passes with a record-reset marker. The release owner makes a git change in the file `record-reset.yaml`, with the keys `by` and `reason`. The run then writes the record at generation plus one.

### Runs from two machines

The fence does not stop a run that read the record, paused, and then changes the cluster. The refusal of the final write does not undo the changes that the run already made.

So the fence does not replace the lease file. The hand-made lease file for live runs on kore-nonprod stays. Nobody builds a start claim now, because a claim only moves the gap to the person who clears a stuck claim.

### Before the flag goes on

- One recorded run on the local platform shows two runs that race.
- The step that resets the record is in writing.
- owner-main says yes to the flag.

## Not stated here

This record does not state what a run does when the cluster does not exist or does not answer. It does not state the text of the refusal. The ticket asks that the error name both versions and the fix.

## When to examine it again

- At the first timer or second machine that runs the command on kore-nonprod or kore-prod without a person.
- A later decision, after a live proof, is necessary to remove the lease file.

## Consequences

- While the flag is off, the fence refuses no run.
- A person or an agent still makes the lease file by hand for each live run on kore-nonprod.
