---
status: proposed
scope: platform
summary: A bump of one release file under infra/environments/nonprod/services declares Safety pattern staged-release, with a byte-identical prod render and the release file as the revert.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0406: A nonprod release bump declares staged-release

Source: [`infra/plans/23-undercurrent-on-corekraft.md` § The Live Point](../../infra/plans/23-undercurrent-on-corekraft.md#the-live-point)

Refines: [The platform bumps the app record and the judge merges it dark](../domains/app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md), and [Live proof gates activation, not merge](../decisions/0077-live-proof-gates-activation-not-merge.md). It adds a pattern to the list that [Live proof gates activation, not merge](../decisions/0077-live-proof-gates-activation-not-merge.md) names, and that pattern lets a nonprod release reach nonprod at merge, before any gate of that record runs. This record states that gap, and two points stay open in it.

## Context

A bump of a release file on nonprod met two refusals. The feature-flagged pattern needs a flag in the diff, and the expand-contract pattern needs a merged expand step. Owner-main gave a per-pull-request override each time.

The platform bump of an app record merges dark under [The platform bumps the app record and the judge merges it dark](../domains/app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md). That route is unchanged by this record.

## Decision

1. **A diff fits staged-release when it bumps one file.** The file is a release file under `infra/environments/nonprod/services/`, and it exists at the merge base. A diff that adds, deletes or renames the file fits no pattern here, because it has no previous file to revert to. A diff that holds any other path, or a second release file, does not fit.
2. **The body shows the prod render and the revert.** It holds one line `Prod render: byte-identical`, and one line `Revert: <path of the release file>`. The judge refuses the pattern without both lines. `pr open` refuses it too when it reads the diff itself and the pattern check is in enforce.
3. **The render line is the writer's own.** The judge does not rerun the render, and its verdict says so.
4. **The pattern adds one value to the pattern list.** Each earlier pattern keeps its match rule.

## Consequences

The flag `judge-staged-release`, off by default, gates the pattern: the judge and `pr open` accept `staged-release` only while the flag is on. The flag gates the pattern, not each release. Once the flag is on, a release still reaches kore-nonprod with no live run before merge. The pull request that carries this record says so. This record does not turn the flag on. A further condition of the flag is that the review definition knows staged-release and its eval shows it. This condition holds before anybody turns the flag on. Idea records accept the value staged-release while judge-staged-release is off; the judge and `pr open` still refuse it until the flag is on.

[Live proof gates activation, not merge](../decisions/0077-live-proof-gates-activation-not-merge.md) and the activation principle require each pattern to keep new behaviour off or hidden. This pattern does not do that at merge, and this record states that gap. The advisor decided on 2026-12-23 that the gap is stated here and in the pull request, and the record stays `proposed`. Two points stay open in this record:

- whether a bump that matches this pattern needs a `Live run:` line, or is named as an exception to the activation principle;
- whether a platform-made bump of the same file keeps the dark-launched route of the record it refines, or may take this pattern.
