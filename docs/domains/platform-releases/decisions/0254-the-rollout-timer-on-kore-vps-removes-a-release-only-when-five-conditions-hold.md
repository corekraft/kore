---
status: accepted
summary: The rollout timer on kore-vps removes a release only when five conditions hold, and a session removes each release that stays.
date: 2026-12-11
last-verified: 2026-12-11
---

# ADR 0254: The rollout timer on kore-vps removes a release only when five conditions hold

Source: the advisor decision in [Decide how a revert of a flag-on removes its Helm release on kore-vps](https://github.com/corekraft/kore/issues/4242#issuecomment-7623677908), ticketed as [docs(platform): record when the rollout timer of kore-vps removes a release](https://github.com/corekraft/kore/issues/4759)

Parent: [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404)

## Context

Two accepted records say that the rollout timer removes no release:

- [A timer on kore-vps rolls out the platform from main](0247-a-timer-on-kore-vps-rolls-out-the-platform-from-main.md) says "The timer never removes a release."
- [Platform releases reach vps by a recorded rollout and roll back by revert](0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md) says a flag turned off is not a rollback until its leftover release is explicitly uninstalled.

The advisor decision on the revert of a flag-on changes that rule. This record sets the new rule. Both older records get a dated note that points here.

## Decision

**Pick.** The rollout timer removes a release only when each of these five conditions is true:

1. The flag of the release is off in the commit that the run applies.
2. A run of the timer added the release. The release has the Helm label `kore.dev/added-by=rollout-timer`.
3. The namespace of the release holds no retained data. The timer never uses `--purge-data`.
4. The component owns no CRD and no CRD group.
5. No release that stays depends on it.

The timer removes a dependent release first. Every other release that is off stays. The run reports each release that stays, with its reason, and continues. A run by hand without `--on-host` still refuses.

A session removes a release that stays, with `kore platform uninstall` and the hand rollout steps of [A timer on kore-vps rolls out the platform from main](0247-a-timer-on-kore-vps-rolls-out-the-platform-from-main.md#a-hand-rollout-and-the-timer). If the command refuses, the release stays until its flag is on again or until a new decision.

### What the record holds

- The five conditions above.
- The report of each release that stays. The run writes it, with the reason.
- The person or session that removes a release that stays: a session, with the uninstall command.
- The flag `platform-rollout-remove`, which holds this rule. The ticket that selects the releases to remove adds this flag, off in vps. The ticket that labels each added release, [feat(platform): label each release that the on-host run adds, flag off](https://github.com/corekraft/kore/issues/4761), reads the flag later.

## Consequences

This decision changes the rule that the timer never removes a release. It keeps these rules:

- A release that the timer did not add stays. A revert never removes it.
- No release is removed by `helm rollback`.
- The uninstall still never uses `--purge-data` from the timer.

This decision turns no flag on and permits no host change.
