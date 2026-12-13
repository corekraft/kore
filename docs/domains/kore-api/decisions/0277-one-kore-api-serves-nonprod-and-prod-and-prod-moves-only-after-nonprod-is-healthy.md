---
status: proposed
summary: One Kore API serves kore-nonprod and kore-prod: a change reaches kore-nonprod first, and the same release digest moves to kore-prod only when the nonprod Application is Healthy and its canary has stayed green for the set time.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0277: One Kore API serves nonprod and prod, and prod moves only after nonprod is healthy

Source: [`infra/plans/23-undercurrent-on-corekraft.md` § Undercurrent inside, canary on](../../../../infra/plans/23-undercurrent-on-corekraft.md#undercurrent-inside-canary-on)

## Context

[Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190) moves tenant state into the Kore API. The Kore API then serves two environments, kore-nonprod and kore-prod. Each runs in its own k3s VM on one host. The layout comes from [kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](../../host-node/decisions/0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md).

Without a rule for the order, a change could reach kore-prod before kore-nonprod has run it. This ADR records that one Kore API serves both environments, and that a change reaches kore-prod only after kore-nonprod.

## Decision

- One Kore API serves kore-nonprod and kore-prod.
- A change goes to kore-nonprod first.
- The release digest that nonprod runs moves to kore-prod only when both hold: the nonprod Application is Healthy, and its canary has stayed green for a set time. The same digest serves both environments, so a promotion does not build again ([Each app version has one signed release for all environments, and each environment adds only its values](0280-each-app-version-has-one-signed-release-for-all-environments-and-each-environment-adds-only-its-values.md)). [Choose how long the canary stays green before the prod digest moves](https://github.com/corekraft/kore/issues/5212) gives that time. This ADR states no value for it.
- A failure stops the promotion and reverts nonprod.

## Consequences

- A change that fails shows on kore-nonprod first. kore-prod keeps its last digest, because the promotion stops.
- The set time is not in this ADR. A later choice can change it without a change to this decision.
- The proof of a flag on kore-nonprod is still governed by [A live proof on kore-nonprod clears the same flag for kore-prod](../../evidence-activation/decisions/0268-a-live-proof-on-kore-nonprod-clears-the-same-flag-for-kore-prod.md). This decision does not change that rule.
