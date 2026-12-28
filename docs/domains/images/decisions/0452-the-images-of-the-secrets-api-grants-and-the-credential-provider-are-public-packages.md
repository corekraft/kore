---
status: accepted
summary: The images of the Secrets API, Grants and the credential provider are public packages on GHCR, and no other platform image is decided by this record, because a public package cannot become private again.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0452: The images of the Secrets API, Grants and the credential provider are public packages

Refines: [App images are trusted by the platform workflow's identity and three attestations](0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md), which says that the workflow pushes an app image to a private GHCR package. This record gives those three images a public package. It follows [The image of apps/lanes is a public package](0439-the-image-of-apps-lanes-is-a-public-package.md).

## Status

Accepted on 2026-12-28 by the owner.

## Context

Three platform images are to be published to GHCR: the image of apps/secrets-api, the image of apps/grants and the image of apps/credential-provider. This record decides their visibility.

## Decision

The image of apps/secrets-api, the image of apps/grants and the image of apps/credential-provider are published as public packages on GHCR. This refines the origin rule of [App images are trusted by the platform workflow's identity and three attestations](0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md) for those three images.

This record covers these three images only. It gives no decision for another platform image.

## Reasons

- The images hold the compiled code of this repository, which is public, and public libraries: the npm registry for the Secrets API and Maven Central for Grants and the credential provider.
- A private package needs a pull credential in each cluster that runs its image. The workload charts of this repository take that credential as `imagePullSecret`.

## Consequences

- A public package cannot become private again. This choice cannot be undone.
- The workflow gets no new right for this record. The package visibility is shown by a pull without a login, after the first push.

## Before the first publish

Each first publish of one of the three images needs this:

1. Before the merge, owner-main reads a clean scan of an image from the exact head. The release then scans the bytes that it pushes. The scan follows [The image workflow reads each file of an image for secrets before the push](0370-the-image-workflow-reads-each-file-of-an-image-for-secrets-before-the-push.md).

## After the first push

A pull of the image without a login shows whether the package is public. That pull is the check that the package is public. It needs no new right in the workflow.
