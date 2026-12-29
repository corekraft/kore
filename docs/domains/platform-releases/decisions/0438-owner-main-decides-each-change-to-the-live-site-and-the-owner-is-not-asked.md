---
status: accepted
summary: owner-main decides each change to the live site, by a merge or by a release, and the owner is not asked; the owner still decides money, deletion of data, a step that cannot be taken back, a direct action on the live cluster and a real stored token.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0438: owner-main decides each change to the live site, and the owner is not asked

Refines: [A release pull request lands through the judge on a release content proof](../../factory/decisions/0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md), which gives no owner-main condition for a release pull request. It also refines [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md), because the owner still decides the points under "Still the owner". It also refines [Merging is safe](../../../principles/changes/merging-is-safe.md) and [Agents have full autonomy, except for money](../../../principles/safety/agents-have-autonomy-except-for-money.md), which name owner-main for the live site. The reason: nobody asks the owner for a step that costs nothing and that an agent can take back.

## Status

Accepted on 2026-12-27 by the owner. The owner wrote this, word for word:

`no you are allowed to merge any change that affects the live site`

## Context

A release pull request changes `CHANGELOG.md` and `.release-please-manifest.json`. The tag run publishes signed charts and mirrors images. Prod holds its platform charts by digest, so a prod platform update moves them. A merge to `main` can change the live site with no release, because prod reads several paths from `main` at each merge.

## Decision

owner-main decides each change to the live site, by a merge or by a release. The owner is not asked. Such a merge or release needs all of these:

1. Each required check and the review are green at the exact head.
2. The pull request shows the change on the live site, as a render or a file comparison. It also names the way back.
3. Only one such change goes at a time.
4. owner-main approves the exact head, and the approval line names the path.
5. A look at the public names from outside follows the change. When the look shows a fault, the way back comes first.

For a release, the comparison covers each commit since the last release tag.

A file of the live site is each file under `infra/environments/prod/`, `infra/services/` and `infra/charts/golden-path-workload/`. A switch of the live site is a flag in the prod overlay or in `infra/environments/prod/flags/`.

### Still the owner

The owner decides each of these:

- money;
- deletion of stored data, or a step that nobody can take back;
- a direct action on the live cluster: a sign-in, `kubectl`, `platform up` or a run by hand;
- a real stored token.

### Product activation

A product activation through its recorded gates stays as it is: the factory decides it ([The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md)). This record adds no gate to it.

### Switches of the test system

Switches of the test system may be in a release. owner-main allows each one alone, after its proof on kore-local. Then an update of the test system can use the release, with the way back ready.

## What a release does on prod by itself

The source showed these statements on 2026-12-27:

- The tag run of `.github/workflows/release.yaml` runs only on a tag that matches `v[0-9]+.[0-9]+.[0-9]+` (line 4). The job `mirror` (line 446) and the job `charts` (line 829) each run only when `github.ref_type` is `tag`.
- `release-please-config.json` sets `"release-type": "simple"` (line 3) and names no extra file, so the release pull request changes `CHANGELOG.md` and `.release-please-manifest.json` only.
- `infra/charts/platform-config-delivery/templates/applications.yaml` sets each platform chart's `targetRevision` to a digest (line 16). The platform charts move only with a prod platform update.

## What moves on prod at a merge

The source showed these statements on 2026-12-27:

- `infra/environments/prod/environment.yaml` turns `golden-path-follow-main` on (line 120).
- `tools/kore/src/platform/golden-path-delivery.ts` turns that flag into `followMain: true` (lines 243 and 244).
- `tools/kore/src/platform/golden-path-args.ts` passes `revision=main` when `followMain` is true (lines 119 and 120 pass the argument, line 127 chooses `main`).
- `infra/charts/golden-path-delivery/templates/applicationset.yaml` reads these paths at the revision that the argument sets:
  - the service files `infra/environments/<environment>/services/*.json` and `*.release.json` (lines 43, 58 and 59);
  - the flag files `infra/environments/<environment>/flags/<service>.json` (line 214), with the release files (line 212);
  - the chart `infra/charts/golden-path-workload`, as `path` at `targetRevision` (lines 88 and 89, with `workloadPath` set in `infra/charts/golden-path-delivery/values.yaml` line 7);
  - the service records `infra/services/*.yaml`, as `registrationsPath` (line 69).
- `infra/charts/golden-path-delivery/templates/service-records.yaml` reads `recordsPath`, which `values.yaml` sets to `infra/services` (line 5), at the same revision (line 23).
- The ApplicationSet syncs by itself: `automated` with `prune` and `selfHeal` (lines 225 to 227).

So prod reads these paths from `main` at each merge, and a merge that changes one of them changes prod. Such a merge follows the points of the Decision.

## Open

Whether prod follows `main` or a release is a later question for the owner. This record decides nothing about it.

## Consequences

- A change to the live site waits for owner-main, not for the owner.
- No tool checks this rule yet.
