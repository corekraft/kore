---
status: accepted
summary: The release-gate job runs one at a time. GitHub keeps only the newest commit behind it and cancels the gate of each older waiting commit, whose change the newest commit contains.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0521: One release gate waits at a time, and only the newest commit waits behind it

Source: the owner's decision of 2027-01-02, for [Merge 250 pull requests an hour on the fixed agent host](https://github.com/corekraft/kore/issues/4409)

Refines: [A release waits for the push runs of its own commit, not for a second run of the integration tests](0493-a-release-waits-for-the-push-runs-of-its-own-commit-not-for-a-second-run-of-the-integration-tests.md)

## Context

Each push to main starts one `release-gate` job. The job sleeps until the push runs of its commit end. GitHub Actions allows 20 jobs at once.

On 2027-01-02 at 05:39Z, 7 of the 12 jobs that ran were release gates. The check runs that they waited for were in the queue, with 32 runs in total. The last 32 gates that ended used 264 job-minutes, which is 8 for each merge. At 200 merges an hour, 20 jobs give 6 job-minutes for each merge.

## Decision

- The job `release-gate` has the concurrency group `release-gate`, with `cancel-in-progress: false`.
- One gate runs. One gate waits behind it with no job slot. When a newer commit arrives, GitHub cancels the gate that waits and keeps the newer one.
- The gate that runs is never cancelled by a newer commit. If it were, a steady flow of merges would cancel each gate and no release would pass.
- `release-please` does not run after a cancelled gate, because it needs a gate that ended with success.
- What the gate checks does not change.

## Consequences

- A release still needs green push runs on the commit that its gate names.
- A commit in the middle can have no green gate of its own. A later commit contains it, and the gate of that commit decides.
- The newest gate can wait for the gate before it, for up to 55 minutes.
- [A timer on kore-vps applies the host layer and holds what the accept rule refuses](../../host-node/decisions/0245-a-timer-on-kore-vps-applies-the-host-layer-and-holds-what-the-accept-rule-refuses.md) needs a green gate on each commit that changes a host path. A cancelled gate holds that commit until a hand apply. The owner decided on 2027-01-02 that a green gate on a later commit covers it. A later change of the accept rule does that; until then the hold stays.
