---
status: accepted
summary: An image scan ignore entry names its image by name or by digest, and an entry applies only to findings of that image.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0491: An image scan ignore entry names the image it is for

Source: [fix(images): an image scan ignore entry names the image that it is for](https://github.com/corekraft/kore/issues/9293)

Refines: [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md). This record also refines [The release job blocks an image with a fixable Critical or High finding after a clean audit window](0389-the-release-job-blocks-an-image-with-a-fixable-critical-or-high-finding-after-a-clean-audit-window.md).

## Context

Point 6 of [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) states the rule for an image ignore entry. Each entry has a reason and an expiry date. An entry names a vulnerability ID only.

The release job record states the rule for an accepted entry. It is [The release job blocks an image with a fixable Critical or High finding after a clean audit window](0389-the-release-job-blocks-an-image-with-a-fixable-critical-or-high-finding-after-a-clean-audit-window.md). Point 5 of that record requires an accepted entry to meet the rule. Point 5 also fails an expired entry when its vulnerability ID matches a finding in an image that the release job builds.

An entry with no image applies to findings of every image. An accepted finding of one image can therefore accept the same vulnerability ID in another image. The other image gets no review for this finding and no due date. The ignore file `infra/catalog/image-scan-ignore.json` has no entry today.

## Decision

An image scan ignore entry names its image by name or by digest. An entry applies only to findings of that image.

1. The parser refuses an entry with no image. The error names the image field and asks for a name or a digest.
2. The judge matches an entry to a finding only when the vulnerability ID and the image both match. This rule covers active entries and expired entries.
3. The scan gives each finding the digest of its image reference. The judge can then match an entry by digest or by name.
4. The ignore file stays empty. This record adds no ignore entry.
5. Point 6 of [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) keeps its rule. Point 5 of the release job record keeps its rule.

## Why the image rule replaces the earlier text

The earlier text of point 6 of [Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) named only the vulnerability ID. The earlier text of point 5 of the release job record named only the vulnerability ID. The text did not state which image an entry accepts. An entry for one image would then accept the same vulnerability ID in every image. Point 5 of the release job record must not let an accepted finding of one image accept a finding of another image.

The image rule adds the missing condition. This record replaces the earlier text, and the two records point to this record.

## Consequences

- An accepted finding of one image accepts no finding of another image.
- A check refuses an ignore entry with no image, and the error says how to name the image.
- The ignore file has no entry, so the stricter rule changes no current acceptance of a finding.
- Point 5 of the release job record still fails an expired entry only when its image matches. The vulnerability ID must also match a finding in an image that the release job builds.
