---
status: accepted
summary: The Keycloak image uses the vendor runtime base, which keeps its shell; our layer adds no shell tooling.
date: 2026-12-20
last-verified: 2026-12-20
---

# ADR 0323: Vendor runtime bases keep their shell for the Keycloak image

Source: [`infra/plans/15-next-horizon.md` § Step 6](../../../../infra/plans/15-next-horizon.md#step-6-platform-keycloak-and-backstage)

Refines: [Application runtime images are distroless; builder stages can be anything](0116-application-runtime-images-are-distroless-builder-stages-can-be-anything.md)

## Context

The owner decided on 2026-12-20. The Keycloak image is `ghcr.io/corekraft/kore/keycloak`.

Its base is the vendor runtime of Keycloak 26.8.2, pinned by digest. The start script `kc.sh` is a bash script. The base must keep its shell to run it.

[Application runtime images are distroless; builder stages can be anything](0116-application-runtime-images-are-distroless-builder-stages-can-be-anything.md) requires a shell-free runtime. This record refines that rule for vendor runtime bases only.

## Decision

- The Keycloak image uses the vendor runtime base of Keycloak 26.8.2. The base keeps its shell.
- The vendor decides the runtime of its product. A vendor runtime base is exempt from the distroless test.
- Kore's own layer adds only the provider jar and the output of the `kc.sh` build step.
- Kore's own layer must not add shell tooling or a package manager.
- The base stays pinned by digest and recorded in the approved-images catalog.
- This exemption covers vendor runtime bases only. Every other runtime image stays distroless.

## Consequences

- The Keycloak image has a shell and the vendor's packages. This record does not judge them.
- A review of the image's build file must check that the Kore layer adds no shell tooling and no package manager.
