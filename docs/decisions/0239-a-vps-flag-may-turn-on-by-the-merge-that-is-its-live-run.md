---
status: accepted
scope: platform
summary: In vps, a merge that turns one flag on is the live run, and its outcome follows the run, while the blast-radius window is open.
date: 2026-12-09
last-verified: 2026-12-09
---

# ADR 0239: A vps flag may turn on by the merge that is its live run

Source: [`infra/plans/18-product-lanes.md` § Live proofs on kore-vps](../../infra/plans/18-product-lanes.md#live-proofs-on-kore-vps)

Refines: [Live proofs run on kore-vps, top cross-domain products first](0194-live-proofs-run-on-kore-vps-top-outcomes-first.md), [vps v1 is every applicable flag proven live, one per run, from release locks](0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md)

## Context

The owner wrote on 2026-12-09, in [Let a vps flag turn on by merge, with its live run as the proof](https://github.com/corekraft/kore/issues/4144):

> since local proof won't happen anymore for kore-agents that needs a kore since live proof happens on kore vps.. you now can enable the overlay on kore-vps immediately. rollback of it is simple! so it's also a good test how long the app will be down if something goes wrong.

Until now, a flag turned on in vps only after its own live run and its recorded outcome. The advisor set the words, the order and the blast-radius rule for a merge that is the live run, in its [decision on the flag activation](https://github.com/corekraft/kore/issues/4144#issuecomment-7544180664). The owner's charter gives this to the factory ([The owner keeps only money](../../docs/decisions/0222-the-owner-keeps-only-money.md)).

## Decision

- **In vps, a merge that turns one flag on is the live run.** The pull request names the flag, the release chart and image lock it runs on, its safety pattern and how to revert it. The merge changes the vps overlay, kore-vps follows git and runs it, and `harness flag activate` records the outcome after the run, not before the merge.
- **A failed run is reverted** with `git revert` of that merge.
- **The merge is the live run only while the blast-radius window is open.** The window ends at the first of three events, and each one is the last merge-run:
  - a public name or certificate is served from kore-vps;
  - a real app's flag is activated on kore-vps;
  - data on kore-vps that git, GHCR or a backup cannot recreate exists.
    After the window closes, a flag proves first on the rehearsal k3s or in a sandbox suborg, and the merge then reaches vps with that outcome as its proof. The window rule is the one in [Live proofs run on kore-vps, top cross-domain products first](0194-live-proofs-run-on-kore-vps-top-outcomes-first.md).
- **One new flag per merge** replaces one new flag per proof run in [vps v1 is every applicable flag proven live, one per run, from release locks](0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md).
- **The second opt-in for retained data stays.** A change that can delete retained data keeps its second opt-in, and no merge turns it on without that opt-in. The rule is in [Destruction requires consent, data destruction requires more](../principles/safety/README.md).

## Consequences

- This record changes no code and no rule text. The words for `AGENTS.md`, the judge precheck, the order of `harness flag activate` and the window text of the live-proof decision follow in their own pull requests, and the code lands before the words that describe it.
- A flag may turn on in vps by a merge only after those pull requests land.
- The retained-data opt-in applies to every vps flag-on merge, and the rehearsal k3s applies once the window closes.
