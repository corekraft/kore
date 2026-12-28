---
status: accepted
summary: The placeholder digest of grants in the local image lock stays, because a digest typed by hand is not a pin. kore local up deploys only the digest that it builds, and it keeps that digest in the local state folder for each run.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0443: The placeholder digest of grants in the local image lock stays, and local up deploys only the digest it builds

## Status

Accepted on 2026-12-28. It applies to the first delivery of Grants to local.

The decision answers [Capability request: the lock entry of Grants in the local image lock, for the first delivery of Grants](https://github.com/corekraft/kore/issues/7974). The change is [feat(images): add the grants entry to the local image lock](https://github.com/corekraft/kore/pull/9682).

## Context

The entry `grants` in `infra/catalog/images.lock.json` has a digest of 64 zeros. No build or signed release produced it, so it names no image. The loader checks only the shape of a digest, so the placeholder passes.

`kore local up` does not use the committed digest. It builds each entry from its app folder and records the digest of the built image in `.kore/state/environments/local/local-images.lock.json`. It passes the built image to the app install, so the chart's image values come from the build (`tools/kore/src/local/local.ts`, and `tools/kore/src/app/release.ts`).

Only a release writes the lock from its `images.lock.json`, as the [registry operations guide](../../../operations/registry.md) describes.

## Decision

The placeholder digest of `grants` stays in the committed lock for the first delivery of Grants to local. No one copies a digest from a local build into the lock.

`kore local up` keeps deploying only the digest it builds. The test `kore local up deploys the built grants digest and never the committed placeholder`, in `tools/kore/integration/config/grants-image-lock.spec.ts`, fails if the committed digest reaches an application.

## Reasons

- A local build is not signed by release automation. A digest copied from it would be a pin that release automation does not vouch for, which breaks [Pin everything](../../../principles/platform/pin-everything.md).
- Readers of the lock take its digests as pins. `kore app status`, the registry prune and `kore ops inventory` would show a fake one.
- Keeping the placeholder changes no other entry. The release path refuses the grants entry outside local, because its signer `local-kore-key` is not release automation.

## How to find the version that ran

- On the machine that ran `kore local up`, read `.kore/state/environments/local/local-images.lock.json` in the checkout. The entry `grants` holds the built digest and the signer `local-kore-key`.
- In the local cluster, the Deployment of Grants in the `grants` namespace runs the image with that built digest.
- The local registry holds the image as `registry.kore.local:30500/grants`, under that digest.

## When to examine it again

Examine this record again when one of these happens:

- Release automation signs a build of Grants and writes its digest into `images.lock.json`. The release then replaces the placeholder. No hand edit does.
- A change adds a reader that deploys the grants entry outside local, or treats its digest as a pin.
- The live run of Grants on kore-local, posted on the pull request, shows a state-file digest that differs from the digest the Deployment runs.
- Before Grants reaches any managed environment.

## Consequences

- The lock test checks the shape of the digest only. Its title says so.
- A reader of the grants entry must not treat its digest as a pin until this record changes.
