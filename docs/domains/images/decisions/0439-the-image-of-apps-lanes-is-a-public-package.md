---
status: accepted
summary: The image of apps/lanes is a public package, because its libraries, its base image and its compiled code all come from public source, a private package needs a new pull credential and more rights for the build job, and a public package cannot become private again.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0439: The image of apps/lanes is a public package

Refines: [App images are trusted by the platform workflow's identity and three attestations](0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md), which says that the workflow pushes an app image to a private GHCR package. This record gives that image a public package.

## Status

Accepted on 2026-12-27 by the owner, on [Decision: does apps/lanes publish its image as a private or a public package](https://github.com/corekraft/kore/issues/9441).

## Context

The file `apps/lanes/images.json` already declares that image with `"visibility": "public"`. The build of the Lanes image is requested in [request(images, app release, platform releases): build, sign, release and list Lanes in the catalog](https://github.com/corekraft/kore/issues/7731) and planned in [feat(ci): the caller lanes-images.yml builds and signs the Lanes image behind lanes-images](https://github.com/corekraft/kore/issues/8503).

The caller file `lanes-images.yml` is named in [Two named caller files each sign with one images job at a full commit](0352-two-named-caller-files-sign-with-one-images-job-each.md). It is not on `main` yet, so the turn-on is the step that adds it.

## Decision

The image of apps/lanes is published as a public package on GHCR. This refines the origin rule of [App images are trusted by the platform workflow's identity and three attestations](0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md) for that image.

## Reasons

- The image holds public libraries, a public base image and the compiled code of this repository, all from public source.
- A private package needs a new pull credential, and it gives the build job more rights.

## Consequences

- A public package cannot become private again. This choice cannot be undone.

## Before the first publish

Three points hold before the first publish of the image:

1. This record gives the answer, and the two tickets that say the package stays private point to it: [request(images, app release, platform releases): build, sign, release and list Lanes in the catalog](https://github.com/corekraft/kore/issues/7731) and [feat(ci): the caller lanes-images.yml builds and signs the Lanes image behind lanes-images](https://github.com/corekraft/kore/issues/8503).
2. A clean secret scan of the exact image exists, and owner-main reads its result. The scan follows [The image workflow reads each file of an image for secrets before the push](0370-the-image-workflow-reads-each-file-of-an-image-for-secrets-before-the-push.md).
3. owner-main approves the turn-on of `lanes-images` at its exact head.
