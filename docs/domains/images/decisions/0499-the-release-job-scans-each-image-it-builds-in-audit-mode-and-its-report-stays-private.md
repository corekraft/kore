---
status: proposed
summary: The release job scans each image it builds in audit mode, keeps its report private, and gives each scan step of its own nine minutes.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0499: The release job scans each image it builds in audit mode, and its report stays private

Source: [Scan each Kore-built image in the release job, in audit mode](https://github.com/corekraft/kore/issues/9048)

Refines: [The release job blocks an image with a fixable Critical or High finding after a clean audit window](0389-the-release-job-blocks-an-image-with-a-fixable-critical-or-high-finding-after-a-clean-audit-window.md).

This record also refines [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md).

## Context

- [Decide when a vulnerability blocks a newly built Kore image](https://github.com/corekraft/kore/issues/5880) sets the block rule.
- [docs(images): record when a fixable image finding blocks a release](https://github.com/corekraft/kore/pull/8864) records that rule.
- That pull request records [The release job blocks an image with a fixable Critical or High finding after a clean audit window](0389-the-release-job-blocks-an-image-with-a-fixable-critical-or-high-finding-after-a-clean-audit-window.md).
- This record refines that part and does not repeat it.
- [Scan each Kore-built image in the release job, in audit mode](https://github.com/corekraft/kore/issues/9048) adds the audit scan to the release job.

## Decision

1. **What runs.** The release job scans each image it builds. Syft builds the SBOM and Grype scans it. The repository pins both tools through mise.
2. **Audit mode.** Audit mode refuses nothing. No scan step can fail a release or hang it. `continue-on-error`, `|| true`, the 8-minute whole-run budget and the step time limits hold each scan.
3. **Public output.** The public output is only `scan ran` or `scan failed: <one of the five causes>` and the database record. It holds no finding text and no count. The report stays private.
4. **Credentials.** The scan code passes `DOCKER_CONFIG` to an empty folder. It also passes the `toolVariables` names where set: `PATH`, `HOME`, `TMPDIR`, `DOCKER_HOST` and `GRYPE_DB_CACHE_DIR`. `HOME` goes to the tools. So the tools can read the registry login that `docker login` stores under `HOME`. They do not use it because `DOCKER_CONFIG` points to an empty folder.

   The registry scan runs anonymous. The tools run as the same user in the same job as the token request. Audit mode accepts this. The repository pins the tools and gives them the same trust as docker, gradle and cosign. The registry scan is anonymous. It needs the package to be public, which it is today.

   If that package becomes private, the scan says image not readable. The answer is then a scan before the push or a read-only login, by a new decision.
5. **Kotlin BFF image.** The release job scans the Kotlin BFF image by digest after its push. Jib builds and pushes in one step, so the scan follows the push. Before the switch to enforce, the scan moves before the signature. [Switch the image scan block of the release job from audit to enforce](https://github.com/corekraft/kore/issues/9050) makes that switch.
6. **What was not taken.** The release job does not take a second tar build. A scan of a copy is no scan of the release.
7. **No install for the scan source.** The release job runs the scan source without `npm ci`. Node must map each `.js` import to its `.ts` file. A small `registerHooks` loader in TypeScript does this. It replaces an install or a build in a job that holds the signing right.

## Consequences

- The images lane reads the first tag run.
- [The release job blocks an image with a fixable Critical or High finding after a clean audit window](0389-the-release-job-blocks-an-image-with-a-fixable-critical-or-high-finding-after-a-clean-audit-window.md) stays in audit until the switch.
- [Switch the image scan block of the release job from audit to enforce](https://github.com/corekraft/kore/issues/9050) moves it to enforce.
- [Switch the image scan block of the release job from audit to enforce](https://github.com/corekraft/kore/issues/9050) decides whether the scan gets its own job without these rights.
- [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) keeps its audit-first rule.
