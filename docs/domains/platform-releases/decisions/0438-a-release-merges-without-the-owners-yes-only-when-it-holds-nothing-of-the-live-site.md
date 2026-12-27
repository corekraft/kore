---
status: accepted
summary: A release pull request merges without the owner's yes only when the full run at its exact head is green, no commit since the last release tag changes a file or a switch of the live site, and owner-main approves the exact head; each other release goes to the owner.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0438: A release merges without the owner's yes only when it holds nothing of the live site

Refines: [A release pull request lands through the judge on a release content proof](../../factory/decisions/0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md), which gives no owner or owner-main condition for a release pull request, and [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md), which leaves the owner no non-money decision. This record gives the owner's yes back for changes to the live site. These are a release that holds anything of it, and a merge that changes it. A product activation through its recorded gates is not such a merge: the factory decides it ([The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md)). The reason: a change to the live site can change what every user sees, and the money limit does not cover that. It also refines [Merging is safe](../../../principles/changes/merging-is-safe.md) and [Agents have full autonomy, except for money](../../../principles/safety/agents-have-autonomy-except-for-money.md). Both let an agent merge on its own once its checks hold, so this record adds one recorded exception.

## Status

Accepted on 2026-12-27 by the owner.

## Context

A release pull request changes `CHANGELOG.md` and `.release-please-manifest.json`. The tag run publishes signed charts and mirrors images. Prod holds its platform charts by digest, so a prod platform update moves them. A merge to `main` can change the live site with no release, because prod reads several paths from `main` at each merge. This record says which releases merge without the owner's yes, and which go to the owner.

## Decision

A release pull request merges without the owner's yes only when all four points hold:

1. The full run at the exact head of the release pull request is green.
2. No commit since the last release tag changes a file of the live site.
3. No commit since the last release tag changes a switch of the live site.
4. owner-main approves the exact head.

Each other release goes to the owner.

Points 2 and 3 cover each commit since the last release tag, not only the files of the release pull request.

- A file of the live site is each file under `infra/environments/prod/`, `infra/services/` and `infra/charts/golden-path-workload/`.
- A switch of the live site is a flag in the prod overlay or in `infra/environments/prod/flags/`.

### The exception for four paths

A change under `infra/services/`, `infra/environments/prod/services/`, `infra/environments/prod/flags/` or `infra/charts/golden-path-workload/` counts as nothing live only with a proof at the exact head. The proof covers each object that prod gets from these four paths. It has two checks, and each sum must be equal before and after the change, byte for byte:

1. The workload chart, rendered with the prod settings, with the flags file of the service as one input. The render covers the databases, the migration, the sign-in, the shared gateway and the release file.
2. The Service record object that the `service-records` Application applies from `infra/services/`.

A change that fails one of the two checks goes to the owner. A change of a field in a Service record is such a change. Without that proof, the release goes to the owner.

A line in the prod overlay has no such exception, also when its flag is false.

### Switches of the test system

Switches of the test system may be in a release. owner-main allows each one alone, after its proof on kore-local. Then an update of the test system can use the release, with the way back ready.

## What a release does on prod by itself

These statements were checked in the source on 2026-12-27:

- The tag run of `.github/workflows/release.yaml` runs only on a tag that matches `v[0-9]+.[0-9]+.[0-9]+` (line 4). The job `mirror` (line 446) and the job `charts` (line 829) each run only when `github.ref_type` is `tag`.
- `release-please-config.json` sets `"release-type": "simple"` (line 3) and names no extra file, so the release pull request changes `CHANGELOG.md` and `.release-please-manifest.json` only.
- `infra/charts/platform-config-delivery/templates/applications.yaml` sets each platform chart's `targetRevision` to a digest (line 16). The platform charts move only with a prod platform update.

## What moves on prod at a merge

These statements were checked in the source on 2026-12-27:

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

So prod reads the four paths of the exception from `main` at each merge, and a merge that changes one of them changes prod. owner-main reads it first. When the proof above does not show that nothing changes on prod, the owner decides before the merge. This does not apply to a product activation through its recorded gates.

## Open

Whether prod follows `main` or a release is a later question for the owner. This record decides nothing about it. No tool checks this rule yet. The merger is to run `git diff --name-only` from the last tag to the head, for the paths above.

## Consequences

- A release that holds nothing of the live site needs no ask of the owner. Each other release waits for the owner.
- No tool checks this rule yet.
