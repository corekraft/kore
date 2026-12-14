---
status: accepted
summary: A feature or harness flag that applies to local retires once it is on in local, has a recorded local outcome and has a recorded activation in local; no soak, and no read of any other environment. The rule starts only while the flag-retire-local flag is on in the local overlay; until then the soak rule of A feature flag retires after it soaks on in every environment it applies to applies.
date: 2026-12-10
last-verified: 2026-12-10
---

# A feature or harness flag retires once it is proven and activated in local

Source: [Retire a feature or harness flag as soon as it is proven in local](https://github.com/corekraft/kore/issues/3894).

Replaces, for a flag that applies to `local`, the eligibility rule of [A feature flag retires after it soaks on in every environment it applies to](0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md). It keeps that rule for a flag that does not apply to `local`.

Refines the live-proof gate of [It just works](../../../principles/platform/README.md) and of [A local proof clears a flag for every non-local environment](0188-local-proof-clears-a-flag-for-every-non-local-environment.md). Under this record, retiring a flag starts its behaviour in every other environment with no live run there and no release-gate clearance. Why: the owner decided on 2026-12-08 that a flag proven in local is permanent, so the flag and its off path go, and the gate that would keep the flag off elsewhere no longer applies to a flag that is removed. The gate stays for every flag that is not retired.

## Status

Accepted by the owner on 2026-12-08 on the issue linked above. The rule takes effect only while the `flag-retire-local` harness flag is on in the local overlay. The flag is off in local when this record is written, and it stays off until `harness flag activate` turns it on. The `harness flag retire` command reads the flag: while it is off, a feature flag keeps the soak rule and a harness flag is refused.

## Context

A flag that is on and proven in local still waits for a soak in every other environment its manifest entry lists. No feature flag is on in `vps` or `managed-example`, so none can retire, and its off path and tests stay in the code for ever. The owner decided that a working flag becomes permanent, and the flag goes away, once it works in the local overlay.

## Decision

- **Scope.** A feature flag or a harness flag that applies to `local` is eligible when all three hold in `local`:
  - the flag is on in the local overlay;
  - `local` has a recorded outcome for the flag;
  - the ledger has an activation of the flag in `local`.
- **No soak, no other environment.** The rule reads no other environment. It does not read whether the flag is on in `vps` or `managed-example`, and it has no soak period. It needs no release-gate clearance, because the release gate has recorded no clearance yet.
- **Result.** The behaviour starts in each other environment at its next rollout, without a live run there. The way back is a revert of the retirement pull request.
- **Environment settings stay.** If an environment must not have the behaviour, the retirement keeps that as an environment setting, not as a feature flag.
- **A flag that does not apply to `local` keeps the soak rule.**
- **Environment flags stay out.** They are environment settings, so `harness flag retire` still refuses them.
- **Harness flags keep both entries.** A retired harness flag keeps its catalog entry, marked `retired: true`, and its entry in the local overlay with the value `true`. The catalog entry loses its `requires`. An older harness bundle reads the overlay of the main checkout. An entry that is absent reads as off, so an older bundle would turn the behaviour off. The entry stays on, so an older bundle keeps the behaviour. The catalog entry stays because the kore config check rejects an overlay entry that has no catalog entry. The kore config check also rejects a retired flag whose local entry is not `true`. The audit still checks the flag, because the overlay check reads each `true` entry and needs a proof for it, and the retirement's recorded outcome is that proof. Both entries stay until a later change can show that no older harness bundle reads them; building that check is not part of this decision.
- **Feature flags leave no entry.** A retired feature flag leaves the flag catalog and every overlay, as the soak rule says.

## Consequences

- The retirement can happen in local before any other environment has a live run.
- A retired harness flag's catalog entry and its local overlay entry both stay, so a reader of the catalog sees the flag marked `retired: true`, and the local overlay keeps it `true`.
- The rule has no check of other environments. A behaviour that must stay off somewhere needs an environment setting, which this record keeps.
