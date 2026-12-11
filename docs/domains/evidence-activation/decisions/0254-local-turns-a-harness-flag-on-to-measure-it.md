---
status: accepted
summary: A flag of any kind turns on in local only to measure it, and a live run stays the proof for every other environment.
date: 2026-12-11
last-verified: 2026-12-11
---

# ADR 0254: Local turns a harness flag on to measure it

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 4](../../../../infra/plans/11-agent-delivery-loop.md#step-4-feature-flags-and-activation-proof), and [harness flag activate turns a flag on in local without an outcome, so it can be measured](https://github.com/corekraft/kore/issues/3032), where the owner's decision of 2026-12-01 is recorded.

## Context

A flag can be measured only while it is on. The outcome of a measured flag, such as the re-review finding rate of the flag `review-delta`, exists only with the flag on. Before this record, `harness flag activate` refused a local activation until a confirmed verification outcome was recorded, so the measurement could not start.

The owner decided on 2026-12-01 that turning a flag on in local is not gated by a recorded outcome, and that the outcome gates what comes after local. This record refines the [It just works](../../../../AGENTS.md#platform) rule of AGENTS.md, which said that only `harness flag activate` turns a platform flag on, after a recorded live-run verification outcome.

The owner wrote "a flag", not "a harness flag". The advisor therefore decided on the issue that the rule covers every flag kind. A feature or environment flag changes what runs in a cluster, and `kore local up` must converge on its first run, so an unproven flag can break it. The Decision names how a failed run leads back to that flag.

## Decision

- **Local only.** `harness flag activate` turns a declared flag on in the `local` environment to measure it, with no recorded verification outcome. The rule holds for every flag kind: harness, feature and environment. A flag that the manifest does not declare is never turned on this way.
- **The proof is a measurement.** The activation records its proof as `measurement`. A flag on under that proof is measuring, not proven, until a verification outcome is recorded for it in local.
- **A live run is still the proof for every other environment.** Every other environment, and any overlay marked production, keeps the outcome gate: a live run, an owner waiver, or the release-gate clearance of [A local proof clears a flag for every non-local environment](0188-local-proof-clears-a-flag-for-every-non-local-environment.md). A flag on in local never counts as proof for another environment.
- **A failed `kore local up` points at the measuring flag.** When `kore local up` fails, its output names each flag that is on in local under the `measurement` proof, and it names `harness flag progress` as the command that shows each flag and its proof.

## Consequences

- A feature or environment flag can be on in local with no outcome. Such a flag can break `kore local up` on its first run, so the failure output is how a run leads back to it.
- The failure pointer is a requirement of this record. The change that builds it is not part of the pull request that adds this record, so until that change lands a failed `kore local up` does not yet name the measuring flag.
- Other environments and production keep their gate. No live-run requirement and no release-gate clearance is removed for them.
- The record is a local exception to the outcome gate. Reverting it restores the gate for local as well.
