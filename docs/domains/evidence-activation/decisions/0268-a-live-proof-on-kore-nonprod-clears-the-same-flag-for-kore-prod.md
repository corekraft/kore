---
status: accepted
summary: Refines local proof clears a flag for every non-local environment: a confirmed live-run outcome on kore-nonprod clears the same flag for kore-prod, so both overlays turn the flag on together.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0268: A live proof on kore-nonprod clears the same flag for kore-prod

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 4](../../../../infra/plans/11-agent-delivery-loop.md#step-4-feature-flags-and-activation-proof)

Refines: [Local proof clears a flag for every non-local environment](0188-local-proof-clears-a-flag-for-every-non-local-environment.md)

## Context

The owner changed the destination. Undercurrent is now the real app under corekraft.ca, with a Let's Encrypt certificate. A local run cannot prove the flags that depend on that public name.

The code accepts a clearance only from a record for the environment `local`. A production overlay refuses an owner waiver. So a flag with no local proof has no route to kore-prod.

[A green run on kore-nonprod counts as proof of a flag](../../host-node/decisions/0260-a-green-run-on-kore-nonprod-counts-as-proof-of-a-flag.md) makes a green run on kore-nonprod proof for nonprod and local proof for prod. It leaves out a flag that needs a public name. A ticket names the change: [feat(harness): let the release gate accept a green run on nonprod as clearance of a flag for prod, flag off](https://github.com/corekraft/kore/issues/4978). It lets the release gate accept a nonprod run behind a flag that is off. Its text keeps a public-name flag refused. This record removes that limit.

## Decision

- **kore-nonprod is the staging of kore-prod.** Its proof stands for kore-prod only while the two run the same flags and charts. See Consequences.
- **The live proof is the prod activation.** A live proof of a flag on kore-nonprod is also the moment the flag turns on in kore-prod. Kore-prod does not need a separate live run. No owner waiver applies.
- **A confirmed outcome clears prod.** A confirmed live-run outcome for kore-nonprod clears the same flag for kore-prod. The activation change turns the flag on in both overlays together.
- **Local proof still clears every non-local environment.** [Local proof clears a flag for every non-local environment](0188-local-proof-clears-a-flag-for-every-non-local-environment.md) keeps its rule. A flag with no local proof, such as a public-name flag, takes its proof from kore-nonprod.
- **Prod keeps its decision line.** The prod activation keeps its one `Decision` line that links an advisor decision. The owner keeps only money.
- **Argo CD carries every update.** Every update of kore-nonprod and kore-prod goes through Argo CD from git. A flag proof on kore-nonprod therefore comes from Argo CD syncing a merged change, or from a branch that Argo CD tracks on kore-nonprod. No agent gets a kubeconfig.

## Consequences

- The harness needs this rule behind a flag that is off, in `harness flag activate` and in the judge's activation check. Until that change lands, both refuse a prod activation on a nonprod run, as they do today.
- `harness flag activate` takes a merge-run source only on kore-vps today. Argo CD from git needs it on kore-nonprod too. A later ticket extends it.
- The "It just works" section of [AGENTS.md](../../../../AGENTS.md) changes in the same change that turns this behaviour on, not before.
- Risk: a proof on kore-nonprod holds only if kore-nonprod has the same flags and charts as kore-prod. Before an activation relies on a nonprod proof, a reviewer compares the two overlays side by side. The reviewer checks the same flags, and the same chart and image pins. A difference blocks the activation. The change author explains the difference before the activation runs.

## How this was decided

By the owner, on 2026-12-12 at about 20:45Z, for the destination of Undercurrent on kore-nonprod and kore-prod.

## Refinement 2026-12-16: a staged flag is not cleared by one proof

For a staged flag, this clearance has a limit. This ADR keeps its words for other flags. The limit is in this ADR:

- [A live proof or an owner waiver clears a staged flag for stage 1 only](0290-a-live-proof-or-an-owner-waiver-clears-a-staged-flag-for-stage-1-only.md).

The line "Argo CD carries every update" covers deployments and platform flags. It does not cover the state of a staged app flag. [Feature flagging is a service with an API and database tables](../../app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md) moves that state to the flag service. A call to the service changes it, and no agent gets a kubeconfig for it.
