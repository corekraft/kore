---
status: accepted
summary: A green live run on kore-nonprod counts as the live proof of a flag for the environment nonprod, and as local proof for a flag that applies to prod; the release gate does not accept such a run yet.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0258: A green run on kore-nonprod counts as proof of a flag

Source: the advisor decided this on 2026-12-12, on [add the nonprod and prod environment overlays](https://github.com/corekraft/kore/issues/4947).

Refines [Local proof clears a flag for every non-local environment](../../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md).

Refines [kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md).

## Context

[kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md) runs the non-prod cluster in the VM `kore-nonprod`. Live proofs run there. The VM holds one k3s node, and its k3s version is the same as prod. It is a closer match to prod than a k3d cluster.

The release gate clears a flag only from a release-gate clearance recorded for the `local` environment. A live run counts only toward the activation of the environment it names. So on the code of main, a green run on `kore-nonprod` does not clear a flag for prod.

## Decision

- **A green run on kore-nonprod is live proof for nonprod.** A green live proof on `kore-nonprod` is the recorded live proof of a flag for the environment `nonprod`.
- **The same run is local proof for prod.** The same run counts as local proof under [Local proof clears a flag for every non-local environment](../../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md) for a flag that applies to prod. Clearance permits the flip. A release is the confirmed activation.
- **One case is not covered.** This decision does not cover a flag whose behaviour needs a public name, a public network path or the real data of prod. Such a flag still needs proof where those exist.
- **Prod keeps its own activation step.** This decision grants no permission and replaces no consent gate.

## Not yet applied

The command does not apply this decision yet. Only a release-gate clearance recorded for `local` clears a flag. `harness flag activate` does not accept a green run on `nonprod`. The environment `nonprod` has no overlay on main until [add the nonprod and prod environment overlays](https://github.com/corekraft/kore/issues/4947) lands.

A later change makes the release gate accept a green run on `nonprod`. It is [feat(harness): let the release gate accept a green run on nonprod as clearance of a flag for prod, flag off](https://github.com/corekraft/kore/issues/4978). That change adds a flag that is off in every overlay. Until it lands, a green run on kore-nonprod does not clear a flag for prod.

## Consequences

- This record changes no code. The release gate behaves as it does today.
- The outcome of a green run on kore-nonprod counts as the recorded live proof for `nonprod`.
- Prod keeps its own activation step. A release is the confirmed activation.
- This record refines the local-proof rule of [Local proof clears a flag for every non-local environment](../../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md). It does not remove the release-gate clearance for local.
