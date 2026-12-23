---
status: accepted
summary: The release job stops an image it builds at a Critical or High finding that has a fix, and never blocks a merge or an image that the release does not rebuild.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0373: The release job blocks an image with a fixable Critical or High finding after a clean audit window

Source: [Decide when a vulnerability blocks a newly built Kore image](https://github.com/corekraft/kore/issues/5880)

Refines: [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md)

## Context

[Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) puts the image findings in audit mode. No scan blocks an image yet.

[Report vulnerabilities in the locked images on a schedule, in audit mode](https://github.com/corekraft/kore/issues/1154) reports those findings on a schedule. It blocks nothing. This record decides when a finding blocks a newly built Kore image.

## Decision

1. **Severity.** A Critical or High finding blocks an image only when a fix exists for it.
2. **Scope.** The block covers each image that the tag-gated release job builds, template images included. The scope follows the job, not a fixed list of images. Mirrored images, seeds and images that other workflows build stay in audit.
3. **Where it runs.** The release job runs the block for each digest that the release builds. The release job scans each image before its push and its signature. An image with a blocking finding gets no release signature and no release image lock. No merge check and no pull request check runs the block.
4. **Unchanged, pinned image.** A new finding never breaks a merge.
   - For a digest that a release does not rebuild, the report lists the finding. A ticket with a due date tracks it. The release gate does not block it.
   - An image that the release job builds again is a new image, even with an unchanged source. Points 1 to 3 apply to it. Such a finding can stop a release. Fix it, or accept it under point 5.
5. **No fix, and accepted findings.** A finding with no fix does not block. It needs an accepted entry. Each entry has a reason and an expiry date, as [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) requires. An expired entry is no longer accepted, and it fails the release gate. The expiry check never runs as a merge check.
6. **Clean window.** The block can start only after 30 consecutive nightly runs. The runs come from [Report vulnerabilities in the locked images on a schedule, in audit mode](https://github.com/corekraft/kore/issues/1154). The count starts at the first green scheduled run. In those runs, no image of point 2 has an unaccepted Critical or High finding, with or without a fix. The closing comment of that ticket records this trigger.

Part B, the switch of a scan from audit to enforce, is not decided here. It stays with the owner and follows a live proof. The clean window in point 6 is a precondition for that switch, not the switch itself.

## Consequences

- The release job scans each image that it builds before the push and the signature. An image with a blocking finding gets no release signature.
- A pinned image that a release does not rebuild cannot stop a release or a merge. A ticket with a due date tracks its finding.
- An accepted entry that passes its expiry date fails the release gate. No merge fails on a date.
- Until the owner decides Part B, no scan blocks an image.
