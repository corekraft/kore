---
status: accepted
summary: The check run builds the secrets API image when one of its inputs changes. The release images of the check run start on each change to a path they are built from, not only to the build script. Both builds push nothing and have a read-only token.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0515: The check run builds the secrets API image, and the release images start on each input they are built from

Source: [9903 check filters for unit reads and the secrets API image](https://github.com/corekraft/kore/issues/10026)

Refines: [The check run of a release pull request builds the release images, and a failed build blocks its merge](0485-the-check-run-of-a-release-pull-request-builds-the-release-images-and-a-failed-build-blocks-its-merge.md).

That record names three cases that build the release images in the check run. This record adds a fourth case. It also adds one build to the check run, for the secrets API image.

## Context

The check run builds the release images only when the build script changes. A change to a Dockerfile, to a source that an image copies, or to a Gradle project of an image does not start that build. The release job builds these images after a release pull request merges. So such a change can pass the check run and still break the release.

The secrets API image has no build in the check run. Its Dockerfile copies sources from `tools/kore`. A broken copy stays hidden until the release job builds the image, which happens after the merge.

## Decision

The check run builds the release images for a pull request of this repository that changes a path that an image needs for its build. Those paths are the folders of the images, the Gradle projects, and the files of `tools/kore` that the Dockerfiles copy. A spec file under `tools/kore/src` or `tools/kore/integration` does not count. A path under `apps/secrets-api` does not count, because the secrets API image has its own build.

The job `secrets-api-image-build` builds the secrets API image in the check run. It runs when a change touches a path that the image needs for its build. It also runs on each run with no range of changes, such as a push to main. The job runs one `docker build` with the Dockerfile of the image.

The job pushes nothing, logs in to no registry, signs nothing and uses no secret. Its token is read-only (`contents: read`). A fork pull request runs the job too, because the job has no secret to protect.

The check aggregate waits for the job. A failed build makes the check run red, and a red check run blocks the merge.

A unit spec reads the build script and the Dockerfiles. It fails when a path that an image copies, a Dockerfile, or a Gradle project is not covered by its filter.

## Consequences

- A change to a path of an image builds that image before the pull request merges.
- A change under `tools/kore/src` also builds the release images, because the images copy that source.
- The check run takes longer for those changes.
- A new image build needs a new line in the filter and a new line in the spec. The spec fails until both exist.

## Ways back

Remove the job `secrets-api-image-build` and its entry in the needs list of the check aggregate. Remove the fourth case from the `release_images` filter, and remove the `secrets_api_image` filter too. The check run then builds the release images only when the build script changes.
