---
status: accepted
summary: The release job stops an image it builds at a Critical or High finding that has a fix, and never blocks a merge or an image that the release does not rebuild.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0389: The release job blocks an image with a fixable Critical or High finding after a clean audit window

Source: [Decide when a vulnerability blocks a newly built Kore image](https://github.com/corekraft/kore/issues/5880)

Refines: [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md)

## Context

[Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) puts the image findings in audit mode. No vulnerability scan blocks an image yet. That record leaves the move to enforce for a later decision. This record decides when a finding blocks a newly built Kore image.

[Report vulnerabilities in the locked images on a schedule, in audit mode](https://github.com/corekraft/kore/issues/1154) adds a scheduled report of those findings. The ticket is open. No workflow runs that report yet, and the report blocks nothing.

## Decision

1. **Severity.** A Critical or High finding blocks an image only when a fix exists for it. A release cannot clear a finding with no fix, so point 5 covers that case.
2. **Scope.** The block covers each image that the tag-gated release job builds, template images included. The scope follows the job and not a fixed number of images. Mirrored images, seeds and images that other workflows build stay in audit.
3. **Where it runs.** The release job runs the block for each digest that the release builds. It scans each image before its push and its signature. A release of an image with a blocking finding then stops. An image with a blocking finding gets no release signature and no release image lock. No merge check and no pull request check runs the block.
4. **Unchanged, pinned image.** A new finding never breaks an unrelated merge.
   - For a digest that a release does not rebuild, the report lists the finding. A ticket with a due date tracks it. The release gate does not block it.
   - An image that the release job builds again is a new image, even with an unchanged source. Points 1 to 3 apply to it. Such a finding can stop a release. Fix it, or accept it under point 5.
5. **No fix, and accepted findings.** A finding with no fix and no accepted entry does not block the release, because a release cannot clear it. The release job lists it as a missing entry, and a ticket with a due date tracks it. Each accepted entry has a reason and an expiry date, as [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) requires. The release gate fails an expired entry that is still present, for each image that the release job builds. The expiry check never runs as a merge check, so a date cannot break an unrelated merge.
6. **Clean window.** The block can start only after 30 consecutive nightly runs. The runs come from [Report vulnerabilities in the locked images on a schedule, in audit mode](https://github.com/corekraft/kore/issues/1154). The count starts at the first green scheduled run, so the report must run clean before the block starts. The closing comment of that ticket records this trigger.
   - In each run, no image of point 2 has an unaccepted Critical or High finding, with or without a fix.
   - A run counts only if it completes, scans every image of point 2 and uses a current vulnerability database.
   - A failed, incomplete, stale or absent run breaks the sequence, and the count restarts. A rerun that completes on the same day counts for that day.
7. **Failed or stale scan.** After the switch, a failed or incomplete scan stops the release of that image before its push and its signature. So does a vulnerability database that is missing, unreadable or out of date, and the job names the cause. A database is out of date when its build date is more than five days before the scan. That is the default age limit of Grype, and the age check stays on. Before the switch, the release job reports these cases and does not refuse.

The delivery loop makes the switch of a vulnerability scan from audit to enforce. Three conditions must hold first.

- The clean window of point 6 is complete.
- The window shows no false positive.
- A live run of the block has a recorded, confirmed outcome.

The switch is its own change. It passes the judge and every gate of the tools that it uses. The stop of the owner still applies. The grounds are rule 5 of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md). It lets the loop move a guardrail to enforce. [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md) gives the factory the move back to audit.

## Consequences

- The release job scans each image that it builds before the push and the signature. An image with a blocking finding gets no release signature.
- A pinned image that a release does not rebuild cannot stop a release or a merge. A ticket with a due date tracks its finding.
- An accepted entry for an image that the release builds fails the release gate when it expires. No merge fails on a date.
- Until the switch, no vulnerability scan blocks an image. The release job reports a failed scan or a stale database, and does not refuse it.
