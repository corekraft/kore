---
status: accepted
summary: The check run of a release pull request builds the images of the release job, and a failed build blocks its merge. The job pushes and signs nothing and has a read-only token.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0485: The check run of a release pull request builds the release images, and a failed build blocks its merge

Source: [ci(release): build the release job images before the release pull request merges](https://github.com/corekraft/kore/issues/9785)

Refines: [The checks of a release pull request start by a dispatch with the job token](0456-the-checks-of-a-release-pull-request-start-by-a-dispatch-with-the-job-token.md).

That record says "The full run and the merge gate stay as they are." This record changes that sentence for the merge gate of a release pull request. Its check aggregate gets one more job, so a failed image build blocks the merge. The full run stays as it is.

## Context

The release job builds its images, pushes them and signs them only after the release pull request has merged. A build that fails there stops the release after the pull request is already in `main`. The check run of the release pull request does not build these images, so it cannot show that failure before the release is cut.

## Decision

The check run of a release pull request runs the job `release-images-build` of the check workflow. The job builds the same images that the release job builds, from the same Dockerfiles, contexts and Gradle projects. A spec compares the full argument lists of its build commands with the release job's commands, in both directions. The check aggregate waits for this job. A failed build makes the check run red. A red check run blocks the merge of the release pull request.

The job runs only in these cases:

- for the release branch of this repository;
- for a dispatch of check on the release branch;
- for a pull request of this repository that changes the build script.

The job pushes nothing, logs in to no registry and signs nothing. It has a read-only token (`contents: read`) and uses no secret.

## Consequences

- A failed release image build now shows on the release pull request before the release is cut.
- The merge gate of a release pull request has one more job. The full run stays as it is.
- The check run of a release pull request takes longer, because it builds eight images.
- A change to the build script or to the release job must keep the two sets of build commands equal.
- If the two sets differ, the spec of the job fails.

## Ways back

Revert the change that adds the job `release-images-build` and its entry in the needs list of the check aggregate. The check run then no longer builds the release images, and a failed release image build shows only after the release pull request has merged.
