---
status: accepted
scope: platform
summary: Records the owner's 2026-11-20 answers on #1485: a deterministic checklist judges app bump and revert pull requests (refines ADR 0109), the platform turns on a platform-owned app flag under a controlled rollout (revises the AGENTS.md flag rule and ADR 0120's reserved list), and app images are copied by a pinned crane copy through the ADR 0143 forward (refines ADR 0143).
date: 2026-11-28
last-verified: 2026-12-03
---

# ADR 0211: App delivery answers revise the bump judge, app flag activation and the copy transport

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [ADR 0109](../domains/factory/decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md), [ADR 0120](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md), [ADR 0143](../domains/images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md) and the AGENTS.md flag rule

Builds on: [ADR 0169](../domains/app-flags/decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) (app flags), [ADR 0172](../domains/app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md) (bumps and the checklist), and [ADR 0173](../domains/evidence-activation/decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md) and [ADR 0174](../domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) (app flag activation). Those four are `accepted` on main.

## Context

The owner answered the parked questions of [#1485](https://github.com/corekraft/kore/issues/1485#issuecomment-7054603903) on 2026-11-20. Three answers change rules that accepted records state:

- ADR 0109 has the judge pane approve and merge every pull request. An application's bump and revert pull requests need no pane ([ADR 0172](../domains/app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md)).
- AGENTS.md and ADR 0120 reserve turning any flag on to `harness flag activate` and to the owner. The platform turns on a platform-owned application flag ([ADR 0173](../domains/evidence-activation/decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md)).
- ADR 0143 leaves the push transport to the vps registry open. The owner chose a pinned `crane copy` for application images.

The owner directed these revisions on 2026-11-28 in [#1588](https://github.com/corekraft/kore/issues/1588), where the owner's own comment records the reversal of the accepted rules on #1485.

## Decision

- **Bump and revert pull requests are judged by a checklist.** The checklist of [ADR 0172](../domains/app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md) is the verdict that the [ADR 0187](../domains/factory/decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md) merge tool reads for a bump or revert of an application record. That merge still runs through the merge tool, as `kore-judge`, with no agent pane and no person. A failed item leaves the pull request open, with that item as a comment and in the owner digest. Every other pull request keeps the judge path of [ADR 0109](../domains/factory/decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md), as ADR 0187 changes it.
- **The platform turns on its application flags.** A flag that an application declares in its `flags.yaml` ([ADR 0169](../domains/app-flags/decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)) is turned on by the platform, with no owner and no decider call, when the criteria its manifest pre-registered hold over its soak window and an outcome is recorded ([ADR 0173](../domains/evidence-activation/decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md), [ADR 0174](../domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)). The exposure is a controlled rollout: a feature flag or a dark launch in version 1, while a canary waits for a later decision. Turning an application flag off needs no criteria.
- **`harness flag activate` keeps every other flag.** A flag of a platform environment overlay turns on only through `harness flag activate`, after one of the three proofs that the AGENTS.md _It just works_ rule names: a recorded live-run outcome ([ADR 0077](0077-live-proof-gates-activation-not-merge.md)), a recorded release-gate clearance of local proof when that clearance path is enabled ([ADR 0188](../domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)), or an owner waiver recorded in an outcome ([ADR 0127](../domains/evidence-activation/decisions/0127-an-owner-waiver-recorded-in-an-outcome-counts-as-proof-for-a-flag.md)). The reserved list of [ADR 0120](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md) keeps "turning a flag on" for those flags. Its one exclusion is a platform-owned application flag.
- **Application images are copied with `crane copy`.** The copy of a signed application image into the vps registry is a pinned `crane copy`, run from `kore-agents` through the [ADR 0143](../domains/images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md) forward. It moves the digest through the registry's API and needs no node access. This decides the transport that ADR 0143 left open for application images only. A release image keeps the path ADR 0143 gives it, and `withPublishSession` stays refused for a managed environment.

## Consequences

- AGENTS.md (the _It just works_ flag rule), ADR 0109, ADR 0120 and ADR 0143 are revised in the same pull request. Each links this record and the owner's 2026-11-20 comment on #1485.
- The `kore-platform` GitHub App that opens bump and revert pull requests is still the owner's to create ([ADR 0172](../domains/app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md)), so the vps run waits for it.
- [ADR 0172](../domains/app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md) to [ADR 0174](../domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) are `accepted` on main. This record decides the rules they rest on, not their mechanics.
