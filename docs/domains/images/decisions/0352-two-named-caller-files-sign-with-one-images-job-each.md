---
status: accepted
summary: Two named caller files, agent-runtime-images.yml and lanes-images.yml, may each hold one images job that signs by calling app-images.yml at a full commit on a push to main; one file per application, no second signing job in images.yml, and the signer guard admits exactly these two names.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0352: Two named caller files each sign with one images job at a full commit

Source: [the workflow layout decision on Publish the agent-runtime image from main behind the flag agent-runtime-images](https://github.com/corekraft/kore/issues/8378#issuecomment-7968897013)

Refines: [Managed platform images from the mirror](0044-managed-platform-images-from-the-mirror.md). That record's signer guard admits one named nightly job and the tag-gated release jobs. This record adds one images job in each of two named caller files.

## Context

Each application that publishes from main needs its own caller of the image build. `images.yml` is the caller for Undercurrent, and only its `images` job may hold `id-token` or `packages` write. `app-images.yml` uploads its tar files under the fixed artifact names `jib-images` and `oci-images`. One workflow run shares its artifact names, so two calls to `app-images.yml` in one run clash. A second signing job in `images.yml`, or a second call on the same push, would put both applications in one run.

## Decision

- Each further application gets its own caller file under `.github/workflows/`. The signer guard admits exactly two names, `agent-runtime-images.yml` and `lanes-images.yml`, with no pattern and no wildcard.
- Each of the two files holds one signing job, named `images`. It calls `app-images.yml` at a full 40-hex commit SHA and requests no write scope beyond `id-token` and `packages`.
- Each of the two files runs on a push to `main` only, the same rule as `images.yml`.
- The guard refuses a second signing job in `images.yml`, and a signing scope in a file that no rule admits. It also refuses a call pinned to a branch, a tag, a short ref or a local path. A read-only job beside the images job stays allowed.
- The verdicts on `images.yml` do not change.

## Rejected alternatives

- **A second signing job in `images.yml` with a changed-paths gate.** Both applications still run together, so a push that changes both applications clashes on the artifact names. It also needs the same guard change, and the guard would have to name a second job.
- **A second signing job in `images.yml` with no gate.** The clash happens on every run.

## Consequences

- Each application builds and signs in its own run, so the runs never clash on an artifact name.
- The guard names two files now. A third application needs a further decision and a further named file.
- A first publish checks only the commits of its own push. The first result does not vouch for the older history of the application.
- Not yet proven: a live publish. A later change adds the caller files and turns their flags on.
