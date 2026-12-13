---
summary: CI builds, packages and signs one release for each app version, and each environment deploys that release with its own values. Build, package, sign and push take less than five minutes
hypothesis: CI builds the image, packages one chart for all environments, and signs both, in less than five minutes. Each environment deploys that signed release with only its own values. Then prod runs the exact artifact that was healthy on nonprod, and the platform recovers fast.
expected-outcome: The image digest and the chart digest are the same in local proof, nonprod and prod. Build, package, sign and push take less than five minutes.
measurement: For each release, compare the image and chart digests in each environment. Record the time from the start of the build to the last signed push.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5525
---

# Idea 0279: Build once, sign once, deploy to any environment, in five minutes

## Context

The owner decided this on 2026-12-13. Now CI builds each image one time and signs it by digest, and each cluster refuses an unsigned image. But the Kore API spec makes one chart for each environment. The promotion rule from nonprod to prod has the status proposed, and local proof runs its own build.

The owner sees more than 30 minutes from merge to a signed release now. On 2026-12-13 the last release run took 26 minutes. In it, the image builds, signs and pushes took 4.4 minutes, the chart packaging took 7.4 minutes and the image mirror took 26 minutes. Recovery is slow when a release takes more than five minutes.
