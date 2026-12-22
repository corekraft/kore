---
status: accepted
summary: The node import of the spike cluster checks the keyless signature of the agent-writer image by digest, and no cluster image policy trusts that image.
date: 2026-12-22
last-verified: 2026-12-22
---

# ADR 0330: The spike cluster checks the signature of the agent-writer image at its node import

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 1](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike)

## Context

[The image trust authority](../../images/decisions/0028-image-trust-authority.md) checks each platform image in a cluster policy, and it refuses a branch identity.
The image `agent-writer` runs only on the spike cluster, and the spike cluster serves no image policy.
Its workflow runs by hand on `main`, so its identity names a branch.
A policy in the chart `infra/charts/image-policy` would widen the trust of nonprod and prod for an image that they never run.

## Decision

The node import of the spike cluster checks the signature, and no cluster policy trusts this image.
The import checks the image by digest against one exact issuer and the exact identity `agent-writer-image.yml@refs/heads/main`.
It imports only that digest, and a failed or missing check imports nothing.
The session owner-relay, acting as owner-main, made this decision.
It is on the ticket [the node import of the agent-writer image verifies its signature by digest and fails closed](https://github.com/corekraft/kore/issues/8157#issuecomment-7928944699).

## Consequences

- The rule of The image trust authority does not change for platform images.
- A change that can merge to `main` can change the workflow that signs, so this identity is weaker than a release tag.
- The check guards the import only. It does not stop a person with the host key from an import by hand.
- Before this image runs on nonprod or prod, a new decision must set its trust there.
