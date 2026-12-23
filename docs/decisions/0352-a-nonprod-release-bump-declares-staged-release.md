---
status: accepted
scope: platform
summary: A bump of one release file under infra/environments/nonprod/services declares Safety pattern staged-release, with a byte-identical prod render and the release file as the revert. The judge accepts the pattern only while the judge-staged-release flag is on, and the flag is off.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0352: A nonprod release bump declares staged-release

Source: [`infra/plans/23-undercurrent-on-corekraft.md` § The Live Point](../../infra/plans/23-undercurrent-on-corekraft.md#the-live-point)

Refines: [The platform bumps the app record and the judge merges it dark](../domains/app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md), and [Live proof gates activation, not merge](../decisions/0077-live-proof-gates-activation-not-merge.md). The flag below is the gate that 0077 requires for a pattern that lets a change reach nonprod before a live run.

## Context

A bump of a release file on nonprod met two refusals. The feature-flagged pattern needs a flag in the diff, and the expand-contract pattern needs a merged expand step. Owner-main gave a per-pull-request override each time.

The platform bump of an app record merges dark under [The platform bumps the app record and the judge merges it dark](../domains/app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md). That route is unchanged by this record.

The pattern lets a nonprod release reach nonprod at merge, with no live run in the merge. The advisor decided that the judge accepts it only behind a flag, on [issue 7004](https://github.com/corekraft/kore/issues/7004#issuecomment-7984278350).

## Decision

1. **A diff fits staged-release when it bumps one file.** The file is a release file under `infra/environments/nonprod/services/`, and it exists at the merge base. A diff that adds, deletes or renames the file fits no pattern here, because it has no previous file to revert to. A diff that holds any other path, or a second release file, does not fit.
2. **The body shows the prod render and the revert.** It holds one line `Prod render: byte-identical`, and one line `Revert: <path of the release file>`. `pr open` and the judge refuse the pattern without both lines.
3. **The render line is the writer's own.** The judge does not rerun the render, and its verdict says so.
4. **The flag gates the pattern, not each release.** The judge accepts staged-release only while `judge-staged-release` is on in the local overlay. The flag is off. Turning it on lets every release bump that fits rule 1 declare the pattern; no release is flagged one by one.
5. **The pattern adds one value to the pattern list.** Each earlier pattern keeps its match rule.

## Consequences

Until the owner turns `judge-staged-release` on, a release bump still needs one of the earlier patterns or a per-pull-request override.

One question stays open, and the owner decides it: whether a platform-made bump of the same file keeps the dark-launched route of the record it refines, or may take this pattern.
