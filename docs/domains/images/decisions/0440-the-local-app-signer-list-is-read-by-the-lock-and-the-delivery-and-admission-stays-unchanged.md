---
status: proposed
summary: On kore-local, the image lock and the golden-path delivery accept an app image that a listed app images workflow commit signed, from a local-only list; local admission and every other environment are unchanged.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0440: The local app signer list is read by the lock and the delivery, and admission stays unchanged

Refines: [App images are trusted by the platform workflow's identity and three attestations](0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md) (who may sign an app image, for the kore-local lock and delivery only)

## Status

Proposed on 2026-12-28, with the pull request that adds it.

## Context

[App images are trusted by the platform workflow's identity and three attestations](0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md) trusts an exact list of app images workflow identities, held in `trust.appSubjects` of each environment. On kore-local, admission trusts only the local signing key. The image lock and the golden-path delivery on kore-local must still accept an app image that the app images workflow signed at an exact commit.

## Decision

- On kore-local only, `appSigners.trust.subjects` in the local `image-policy` values names the exact app images workflow commits that the image lock and the delivery accept. The block is keyless with the GitHub issuer, and each subject names the workflow at a 40 hex commit.
- Every other environment refuses the `appSigners` setting and keeps `trust.appSubjects`.
- This change leaves admission unchanged. A later record of Agent Runtime decides admission on kore-local.
- A commit joins the local list before a caller's pin moves to it. [Trust roots, certificate and secret rotation](../../../operations/trust-and-rotation.md) names the list.

## Reason

The local lock and delivery need to verify an app image without changing what admission trusts. A separate local list keeps that change behind the `app-image-trust` flag, which is off on main, and changes no other environment.

## Consequences

- kore-local has a second list of app signers, read by the lock and the delivery. While the flag `local-app-admission` is on, local admission reads it too; that admission is decided in [kore-local starts Agent Substrate and agent-runtime by itself](../../agent-runtime/decisions/0446-kore-local-starts-agent-substrate-and-agent-runtime-by-itself.md).
- Each new app images workflow commit must be added to that list before a caller's pin moves to it, in the same change as the pin.
