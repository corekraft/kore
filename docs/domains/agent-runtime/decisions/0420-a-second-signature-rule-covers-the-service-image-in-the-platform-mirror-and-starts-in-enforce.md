---
status: accepted
summary: A second signature rule covers exactly the one platform-mirror repository of the agent-runtime service image, reads the signature at the original repository, keeps its own list of trusted signers, and starts in enforce.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0420: A second signature rule covers the service image in the platform mirror and starts in enforce

Source: [Step 9: Workload Identity, Application Image Trust, and Policy](../../../../infra/plans/2-implementation.md#step-9-workload-identity-application-image-trust-and-policy)

Refines: [App images are trusted by the platform workflow's identity and three attestations](../../images/decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md) (the service image is in the platform mirror, so it gets a second list of trusted signers that is read at the original repository).

## Context

kore-nonprod pulls the agent-runtime service image from the platform mirror. The signature of that image is stored with the original repository, not with the mirror repository. The existing signature rule of the application images does not name the mirror repository, so it cannot find the signature of the mirrored image.

## Decision

A second signature rule, `kore-app-agent-runtime-mirror`, covers exactly the one mirror repository of the service image, in its digest form and its tag form.

- It reads the signature at the original repository through `source.oci`.
- It keeps its own list of trusted signers, `trust.agentRuntimeMirrorSubjects`, with the signer of the app image workflow.
- It starts in enforce.

This is an exception to the principle [A change activates in stages, each on proof](../../../principles/platform/change-activates-in-stages.md). Its first stage is to observe: a rule reports each action that it would refuse, and it refuses nothing. The exception covers the rule `kore-app-agent-runtime-mirror` only.

The rule can start in enforce because of what it covers, which is checked in the rule itself:

- Its two globs match one repository, the mirror repository of the service image. No other repository is matched.
- It has one authority with one keyless identity, the signer of the app image workflow. It holds no key and no static trust.
- Its source is the original repository, where the signature is stored. A mirror image is trusted only with that signature.

The proof is that the published agent-runtime service image was admitted on kore-nonprod under this rule on 2026-12-26. The record of that admission is [Prove agent-runtime-service on kore-local](https://github.com/corekraft/kore/issues/9208#issuecomment-8080396459).

## Consequences

- The rule covers one repository with one signing identity, and it starts in enforce.
- A rule that covered more than one repository would start in warn, as the observe stage requires.
- An image of the mirror repository with another signer is refused.
- The list of trusted signers is never empty. A render with an empty list fails and names the value to set.
