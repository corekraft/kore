---
status: accepted
summary: A harness, feature or environment flag turns on in local to measure it, with no outcome, behind the flag-activate-measurement switch; kore local up names each measured flag when it fails.
date: 2026-12-11
last-verified: 2026-12-27
---

# ADR 0256: Local turns a harness flag on to measure it

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 4](../../../../infra/plans/11-agent-delivery-loop.md#step-4-feature-flags-and-activation-proof), and [harness flag activate turns a flag on in local without an outcome, so it can be measured](https://github.com/corekraft/kore/issues/3032). The owner decided it on 2026-12-01.

## Context

You can measure a flag only while it is on. The outcome of a measured flag exists only with the flag on. For example, the re-review finding rate of the flag `review-delta` needs the flag on.

Before this record, `harness flag activate` refused a local activation until a confirmed verification outcome existed. So the measurement could not start.

The owner decided on 2026-12-01 that a local activation needs no outcome. The outcome gates what comes after local. The owner wrote "a flag", not "a harness flag". The advisor therefore decided that the rule covers every flag kind.

A feature or environment flag changes what runs in a cluster. `kore local up` must converge on its first run, so an unproven flag can break it. The widening to those kinds therefore needs the failure pointer. The rule first reached harness flags alone. Its wiring into `harness flag activate` landed earlier, in [wire the measurement proof into flag activate in local](https://github.com/corekraft/kore/commit/bb305ffd3). This change adds the wider kinds and the failure pointer. The change sits behind the switch `flag-activate-measurement`, which is off in local.

## Decision

- **Local only.** `harness flag activate` turns a declared flag on in the `local` environment to measure it. It needs no verification outcome. It never turns on a flag that the manifest does not declare this way.
- **Every declared flag kind.** The rule covers a harness flag, a feature flag and an environment flag. A staged flag does not measure. Its own stage record decides, as [A staged flag advances only on a stage record and a return needs a return record](0288-a-staged-flag-advances-only-on-a-stage-record-and-a-return-needs-a-return-record.md) sets. A staged flag still needs an outcome in local.
- **The switch.** The switch `flag-activate-measurement`, read from the local overlay, gates both the wiring and the widening. While the switch is off, `harness flag activate` refuses a local activation without an outcome, for every kind. Turning the switch on is a separate step. It adds no flag.
- **The failure pointer.** When `kore local up` fails, its output names each flag on in local under the `measurement` proof. It also names `harness flag progress --environment local` as the command that shows each feature flag and environment flag and its proof. The proof of a harness flag is in `infra/activations.yaml`.
- **No extra output.** A successful run prints nothing new. A missing record file prints nothing. A broken or unreadable record file prints one note in place of the list. The note does not hide the first failure.
- **The proof is a measurement.** The activation records its proof as `measurement`.
- **The audit and progress rule.** The flag audit and flag progress count a feature or environment flag as measuring in one case only. The switch is on in local, the flag is on, and its local activation record has the proof `measurement`. A measuring flag is not proven. Only local counts it so. A harness flag counts as measuring in local by its kind, as on main.
- **A live run is still the proof for every other environment.** Every other environment, and any overlay marked production, keeps the outcome gate. The gate takes a live run, an owner waiver, or the release-gate clearance of [A local proof clears a flag for every non-local environment](0188-local-proof-clears-a-flag-for-every-non-local-environment.md). A flag on in local never counts as proof for another environment.

## Consequences

- With the switch on, a harness, feature or environment flag can be on in local with no outcome. A failed `kore local up` names each measured flag.
- A feature or environment flag on in local with no measurement record, or with the switch off, fails the flag audit as unproven.
- With the switch off, `harness flag activate` refuses a local activation without an outcome, for every kind.
- A staged flag still needs an outcome in local.
- Other environments and production keep their gate. The change removes no live-run requirement and no release-gate clearance for them.
- The record is a local exception to the outcome gate. Reverting it restores the gate for local as well.
