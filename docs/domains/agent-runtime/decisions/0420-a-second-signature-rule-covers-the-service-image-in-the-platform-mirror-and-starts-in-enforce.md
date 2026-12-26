---
status: accepted
summary: A second signature rule covers exactly the one platform-mirror repository of the agent-runtime service image, reads the signature at the original repository, keeps its own list of trusted signers, and starts in enforce.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0420: A second signature rule covers the service image in the platform mirror and starts in enforce

Source: [Step 9: Workload Identity, Application Image Trust, and Policy](../../../../infra/plans/2-implementation.md#step-9-workload-identity-application-image-trust-and-policy)

## Context

kore-nonprod pulls the agent-runtime service image from the platform mirror. The signature of that image is stored with the original repository, not with the mirror repository. The existing signature rule of the application images does not name the mirror repository, so it cannot find the signature of the mirrored image.

## Decision

A second signature rule, `kore-app-agent-runtime-mirror`, covers exactly the one mirror repository of the service image.

- It reads the signature at the original repository through `source.oci`.
- It keeps its own list of trusted signers, `trust.agentRuntimeMirrorSubjects`, with the signer of the app image workflow.
- It starts in enforce.

## Consequences

- The rule covers one repository with one signing identity, and it starts in enforce. The published service image was admitted on kore-nonprod under this rule on 2026-12-26.
- A rule that covers more than one repository starts in warn, as the other rules do.
- An image of the mirror repository with another signer is refused by the enforce rule. The warn rule still matches it beside.
- The list of trusted signers is never empty. A render with an empty list fails and names the value to set.
