---
status: accepted
summary: A harness flag turns on in local to measure it, with no outcome; the rule widens to every flag kind later, together with the failure pointer for kore local up.
date: 2026-12-11
last-verified: 2026-12-11
---

# ADR 0256: Local turns a harness flag on to measure it

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 4](../../../../infra/plans/11-agent-delivery-loop.md#step-4-feature-flags-and-activation-proof), and [harness flag activate turns a flag on in local without an outcome, so it can be measured](https://github.com/corekraft/kore/issues/3032), where the owner's decision of 2026-12-01 is recorded.

## Context

A flag can be measured only while it is on. The outcome of a measured flag, such as the re-review finding rate of the flag `review-delta`, exists only with the flag on. Before this record, `harness flag activate` refused a local activation until a confirmed verification outcome was recorded, so the measurement could not start.

The owner decided on 2026-12-01 that turning a flag on in local is not gated by a recorded outcome, and that the outcome gates what comes after local. The owner wrote "a flag", not "a harness flag". The advisor therefore decided on the issue that the rule covers every flag kind.

A feature or environment flag changes what runs in a cluster, and `kore local up` must converge on its first run, so an unproven flag can break it. The widening to those kinds therefore lands only together with the failure pointer described in the Decision. This record decides the local rule for harness flags, but `harness flag activate` does not apply it yet: the command still refuses a local activation without an outcome, because `measuringRule` is not wired into it. A later change wires it.

## Decision

- **Local only.** `harness flag activate` turns a declared flag on in the `local` environment to measure it, with no recorded verification outcome. A flag that the manifest does not declare is never turned on this way.
- **Harness flags first.** Until the widening lands, only a harness flag gets this treatment. A feature or environment flag in local still needs an outcome, as it did before this record.
- **The widening lands later, with the failure pointer.** The rule extends to every flag kind, harness, feature and environment, in one change that also builds the failure pointer. The widening does not land before the pointer, so no flag can break the first run of `kore local up` without the failure output naming it.
- **The failure pointer.** When `kore local up` fails, its output names each flag that is on in local under the `measurement` proof, and it names `harness flag progress` as the command that shows each flag and its proof.
- **The proof is a measurement.** The activation records its proof as `measurement`. A flag on under that proof is measuring, not proven, until a verification outcome is recorded for it in local.
- **A live run is still the proof for every other environment.** Every other environment, and any overlay marked production, keeps the outcome gate: a live run, an owner waiver, or the release-gate clearance of [A local proof clears a flag for every non-local environment](0188-local-proof-clears-a-flag-for-every-non-local-environment.md). A flag on in local never counts as proof for another environment.

## Consequences

- Until the wiring lands, `harness flag activate` still refuses a local activation without an outcome, for a harness flag too.
- A harness flag can be on in local with no outcome once the wiring lands. Such a flag can be measured, and it is not yet named by a failed `kore local up`.
- A feature or environment flag still needs an outcome in local until the widening lands with the failure pointer.
- Other environments and production keep their gate. No live-run requirement and no release-gate clearance is removed for them.
- The record is a local exception to the outcome gate. Reverting it restores the gate for local as well.
