---
status: accepted
summary: The release job stops an image it builds at a Critical or High finding that has a fix, and never blocks a merge or an image that the release does not rebuild.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0389: The release job blocks an image with a fixable Critical or High finding after a clean audit window

Source: [Decide when a vulnerability blocks a newly built Kore image](https://github.com/corekraft/kore/issues/5880)

Refines: [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md)

Refined by: [An image scan ignore entry names the image it is for](0491-an-image-scan-ignore-entry-names-the-image-it-is-for.md), [The release job scans each image it builds in audit mode, and its report stays private](0499-the-release-job-scans-each-image-it-builds-in-audit-mode-and-its-report-stays-private.md).

## Context

[Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) puts the image findings in audit mode. No vulnerability scan blocks an image yet. That record leaves the move to enforce for a later decision. This record decides when a finding blocks a newly built Kore image.

[Report vulnerabilities in the locked images on a schedule, in audit mode](https://github.com/corekraft/kore/issues/1154) adds a scheduled report of those findings. The ticket is open. No workflow runs that report yet, and the report blocks nothing.

The release job runs no vulnerability scan yet, and it records no database. This record states what the job must do. [Scan each Kore-built image in the release job, in audit mode](https://github.com/corekraft/kore/issues/9048) adds the scan and the database record.

## Decision

The points below describe the block. The block starts only at the switch from audit to enforce. Before the switch, the release job refuses no release.

The public job log and its artifacts hold no finding. The repository is public, so the reports of the findings stay private. The product lead of Images, in the role `product-lead`, makes the release-day report. Each GitHub release of a tag is the request for its report, and the lead makes it on that day. The report comes from a local scan of the published digests, with the same tool versions and the same database rule. It holds the missing entries, the expired entries and the due dates. It records `schemaVersion`, `built` and `from` of `grype db status -o json` for its scan. The exception to Pin everything in this record also covers that scan. The lead writes each report into `~/lanes/private` on the agent runner. Only the user that runs the lanes can read that folder, because it has mode 700. Each report keeps each open entry of the report before it, with its due date. The lead adds an entry on the day that a report first shows a finding. The lead fixes the finding or accepts it before the due date. When the fix needs another product, the lead writes a request file into `~/lanes/private` for that product lead. The product lead writes the result into the same file. The lead of Images reads the result, and the entry names the request file and its result. The nightly report of [Report vulnerabilities in the locked images on a schedule, in audit mode](https://github.com/corekraft/kore/issues/1154) is private too, and its runs count for point 6.

1. **Severity.** A Critical or High finding blocks an image only when a fix exists for it. A release cannot clear a finding with no fix, so point 5 covers that case.
2. **Scope.** The block covers each image that the tag-gated release job builds, template images included. The scope follows the job and not a fixed number of images. Mirrored images, seeds and images that other workflows build stay in audit.
3. **Where it runs.** The release job runs the block for each digest that the release builds. It scans each image before its push and its signature. After the switch, a release of an image with a blocking finding stops. After the switch, an image with a blocking finding gets no release signature and no release image lock. No merge check and no pull request check runs the block.
4. **Unchanged, pinned image.** A new finding never breaks an unrelated merge.
   - For a digest that a release does not rebuild, the nightly report lists the finding. The product lead of Images adds its entry to the newest release-day report on the day that the lead reads the nightly report. The release gate does not block it.
   - An image that the release job builds again is a new image, even with an unchanged source. Points 1 to 3 apply to it. Such a finding can stop a release. Fix it, or accept it under point 5.
5. **No fix, and accepted findings.** A finding with no fix and no accepted entry does not block the release, because a release cannot clear it. The release-day report lists it as a missing entry. The product lead of Images reads it, and an entry with a due date in the release-day report tracks it. Each accepted entry has a reason and an expiry date, as [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) requires. After the switch, the release gate fails an expired entry that is still present, for each image that the release job builds. Before the switch, the release-day report lists the expired entry, and the release job does not refuse the release. This is the release job's form of the expiry check of [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md). It follows the audit-first rule. The expiry check never runs as a merge check, so a date cannot break an unrelated merge. An expired entry fails the gate only when its vulnerability ID matches a finding in an image that the release job builds.
6. **Clean window.** The block can start only after 30 consecutive nightly runs, counted in the nightly report. The runs come from [Report vulnerabilities in the locked images on a schedule, in audit mode](https://github.com/corekraft/kore/issues/1154). The count starts at the first green scheduled run, so the report must run clean before the block starts. The closing comment of that ticket records this trigger.
   - In each run, no image of point 2 has an unaccepted Critical or High finding, with or without a fix.
   - A run counts only if it completes, scans every image of point 2 and uses a current vulnerability database.
   - A failed, incomplete, stale or absent run breaks the sequence, and the count restarts. A rerun that completes on the same day counts for that day.
7. **Failed or stale scan.** After the switch, a failed or incomplete scan stops the release of that image before its push and its signature. So does a vulnerability database that is missing, unreadable or out of date, and the job names the cause. A database is out of date when its build date is more than five days before the scan. That is the default age limit of Grype, and the age check stays on. Before the switch, the release job reports these cases as a failed scan with its cause, and does not refuse.

The delivery loop makes the switch of a vulnerability scan from audit to enforce. Four conditions must hold first.

- The clean window of point 6 is complete.
- The window shows no false positive.
- A live run of the block has a recorded, confirmed outcome.
- A change of this record has answered the questions under Open.

The switch is its own change. It passes the judge and every gate of the tools that it uses. The stop of the owner still applies. The grounds are rule 5 of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md). It lets the loop move a guardrail to enforce. [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md) gives the factory the move back to audit.

## Exception to "Pin everything"

The vulnerability database of Grype is an input of the release gate. It has no fixed version in the repository. This is an exception to [Pin everything](../../../principles/platform/pin-everything.md), for this database only. The Grype version stays pinned.

A fixed database does not contain the advisories that come after its build. The gate can then pass an image with a known finding. After the switch, point 7 also refuses a database that is more than five days old. A pin thus needs a new change at least every five days.

For each image that it scans, the release job records three values of `grype db status -o json`. They are `schemaVersion`, `built` and `from`. The `from` value gives the address of the database archive and its SHA-256 checksum. The job attaches this record to the GitHub release of the tag. It does this also when the gate stops the release.

Each run adds its own record and replaces no record. To find the database that judged a release, read the records on that release. A record identifies the database. Kore keeps no copy of the database.

We examine this exception again in the change that switches the release gate to enforce. We also examine it in each change of the Grype version. We also examine it if a database causes a wrong result of the gate.

## Consequences

- The release job scans each image that it builds before the push and the signature. After the switch, an image with a blocking finding gets no release signature.
- A pinned image that a release does not rebuild cannot stop a release or a merge. An entry with a due date in the release-day report tracks its finding.
- After the switch, an expired entry fails the release gate, as point 5 says. No merge fails on a date.
- Until the switch, no vulnerability scan blocks an image. The release job reports a failed scan or a stale database, and the release-day report lists an expired entry.

## Open

Before any switch to enforce, three questions are open. A stopped release tells a public reader that the image has a blocking finding. How does the release stop without that? A public list of accepted entries names findings. Where does the list stay then? Where does the workflow keep the nightly report? The nightly report needs its place before the count of point 6 starts. A change of this record answers all three questions before the switch.
