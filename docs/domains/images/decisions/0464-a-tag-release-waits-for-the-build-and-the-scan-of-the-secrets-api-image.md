---
status: accepted
summary: The release job of a tag waits for the build job that scans the secrets API image, pushes and signs only the file that the scan passed, and accepts that a failed build or scan stops the release job.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0464: A tag release waits for the build and the scan of the secrets API image

## Status

Accepted on 2026-12-28 by owner-main.

## Context

The [release workflow](../../../../.github/workflows/release.yaml) builds the image of the Secrets API in the job `build-secrets-api-image`. That job has only the right to read the repository. It builds the image to a file. It scans each file of the image for secrets, as [The image workflow reads each file of an image for secrets before the push](0370-the-image-workflow-reads-each-file-of-an-image-for-secrets-before-the-push.md) requires.

The job `release` pushes the scanned file, signs its digest and writes the image lock. This record decides that `release` waits for the build job, and that these steps stay in `release`.

## Decision

1. The job `release` has one `needs` entry: `build-secrets-api-image`.
2. The job `release` pushes the image file that the scan passed, signs the digest and writes the image lock.
3. A failed build or a failed scan stops the job `release` before any image push. The release fails closed. This is on purpose.
4. An outage of a base image registry stops the build job, so `release` does not run either. [Platform image mirror](0033-platform-image-mirror.md) keeps the mirror out of `release`, so that an upstream outage does not block the reference image. This record accepts the stop for the secrets API image.
5. A separate job that pushes and signs this image is not selected. It would need its own signing right.

## Reasons

- The job `release` checks the sha256 of each image file against the scan result before it pushes. It pushes no file that the scan did not pass.
- The signing steps stay in `release`, so no job gets a new signing right.
- An image file that fails the scan is never published. The job `release` then stops before any image push, and this stop is the intended result.

## Consequences

- The job `mirror` and the job `charts` have no `needs` on the build job. A failed build does not stop them.
- A failed push or a failed tag check of this image fails the job `release` at that step. The steps after it do not run. The jobs that need `release` and attach its locks do not run either. Run the failed jobs again, not all jobs.
- A rerun of the failed jobs pushes the other images of the job `release` again under the same tag. The Secrets API image is not pushed again when its tag already names the digest of the scanned file.
- After the GitHub release of the tag holds the lock of this image, a run of all jobs stops in `release` at the lock check. That check comes after the steps that push the other images of the job. The job `release` pushes those images again under their tags before the check stops the job. The Secrets API image is not pushed.
