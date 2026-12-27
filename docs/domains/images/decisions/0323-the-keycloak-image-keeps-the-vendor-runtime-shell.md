---
status: accepted
summary: The Keycloak image keeps the shell of its vendor runtime base; Kore's layer adds no shell tooling.
date: 2026-12-20
last-verified: 2026-12-20
---

# ADR 0323: The Keycloak image keeps the vendor runtime shell

Source: [`infra/plans/15-next-horizon.md` § Step 6](../../../../infra/plans/15-next-horizon.md#step-6-platform-keycloak-and-backstage)

Refines: [Application runtime images are distroless; builder stages can be anything](0116-application-runtime-images-are-distroless-builder-stages-can-be-anything.md), for the Keycloak image only.

## Context

Owner-main decided on 2026-12-20 under the delegation of the owner. The Keycloak image is `ghcr.io/corekraft/kore/keycloak`. Its base is the vendor runtime of Keycloak 26.8.2, pinned by digest. The start script `kc.sh` is a bash script, so the base must keep its shell.

## Decision

- The Keycloak image uses the vendor runtime base of Keycloak 26.8.2, which keeps its shell.
- Kore's own layer adds only the provider jar and the output of the `kc.sh` build step. It must not add shell tooling or a package manager.
- No other image is exempt. Every other runtime image stays distroless.

## Exception end

- The exception ends in one of two cases.
  - Keycloak publishes a runtime image with no shell that runs the provider jar.
  - A distroless launcher for `kc.sh` is proven in CI.
- Tracking issue: [Capability request: Keycloak image with the Kore session mapper provider, pinned by digest](https://github.com/corekraft/kore/issues/7591). Owner approval: [prod-path-lead's comment on the tracking issue that quotes the approval of owner-main of 2026-12-20](https://github.com/corekraft/kore/issues/7591#issuecomment-7880544667).

## Alternatives

- A distroless Keycloak image built by Kore. Rejected: Kore would own the whole runtime and every security update of the vendor.
- A different launcher instead of `kc.sh`. Rejected: the vendor supports only `kc.sh`, and a new launcher breaks the support.
- Keep the vendor image with no provider jar. Rejected: the session claim needs the jar.

## Consequences

- The build file `images/keycloak/Dockerfile` does not exist yet. A review of that file must check that the Kore layer adds no shell tooling and no package manager.
