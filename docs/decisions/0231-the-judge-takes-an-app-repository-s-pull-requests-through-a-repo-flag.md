---
status: accepted
scope: platform
summary: The judge commands take --repo owner/name, defaulting to corekraft/kore; app mode runs the check job, the full run, the principles review and the declared pattern, and reads the check job for the full run until the app's full workflow is on its default branch.
date: 2026-12-07
last-verified: 2026-12-07
---

# ADR 0231: The judge takes an app repository's pull requests through a repo flag

Source: [`infra/plans/21-undercurrent.md` § Who Does What](../../infra/plans/21-undercurrent.md#who-does-what)

Refines: [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), in its Merge rule. For an app repository, this record makes two exceptions to that rule: the full run, while the app's full workflow is not on its default branch, and the evidence for the head, which app mode does not check. The Decision gives the reason for each.

## Context

The judge merges every pull request, and until now it reads only kore. The
[Undercurrent Plan](../../infra/plans/21-undercurrent.md) moves the Undercurrent
board into its own repository,
[corekraft/undercurrent](https://github.com/corekraft/undercurrent). Its pull
requests must pass the same judge commands. Otherwise a merge by hand would be
the only way to land them.
[Judge route for pull requests of corekraft/undercurrent](https://github.com/corekraft/kore/issues/3558)
builds that route.

The judge and reviewer tokens reach kore and undercurrent only. The owner's
admin step that added the app repository to both App installations was done on
2026-12-06, under
[Widen the judge and reviewer token mint](https://github.com/corekraft/kore/issues/3588).
The grant itself is recorded in
[The judge and reviewer tokens cover undercurrent](../domains/factory/decisions/0230-the-judge-and-reviewer-tokens-cover-undercurrent.md),
and this record does not repeat it.

The factory's advisor made the points below on
[the judge route issue](https://github.com/corekraft/kore/issues/3558) on
2026-12-06 and 2026-12-07. The factory decides credentials and identities
([The owner keeps only money](0222-the-owner-keeps-only-money.md)), so none of
these points needed the owner.

## Decision

1. **The flag.** The judge commands that read or merge a pull request take
   `--repo owner/name`. They are precheck, merge, approve, send-back, diff,
   declaration, the review run and post, and the queue's merge. The default is
   `corekraft/kore`. No environment variable carries the repository, because a
   variable reaches spawned sessions and would send a later command to the wrong
   repository.
2. **App mode.** A command runs in app mode when the repository named by
   `--repo` differs from the origin repository of the main checkout. No list in
   `.claude/harness.json` names the app repositories.
3. **Checks.** In app mode the judge runs four checks: the `check` job of the
   head, the full run, the principles review, and the declared pattern.
4. **The full run.** While `.github/workflows/full.yml` is absent from the
   default branch of the app repository, the judge reads the `check` job of the
   head in place of the full run. It lists the full run as unverified, with the
   reason that the file is not on the default branch yet. That item does not
   block the merge. The judge reads the default branch for this file, never the
   pull request, so a pull request cannot switch the requirement off. The
   exception ends when the file exists on the default branch. From then on the
   full run is required again, with no change to the judge. The check job stands
   in for the full run only because the full run cannot exist until the full
   workflow is on the app's default branch. Without this exception, the first
   pull requests of an app could not land except by hand. This is one exception
   to the Merge rule of
   [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
   which requires a green full run for the head.
5. **Checks that app mode skips.** Each skipped check reads a file or a record
   that exists only in kore:
   - **Scan.** The scan is kore's `mise run scan`. The app repository has no scan
     job, and GitHub secret scanning of the public repository stays on. See
     [Let the judge checklist skip the scan item](https://github.com/corekraft/kore/issues/3572).
   - **Evidence.** The Evidence section and the `kore/evidence` status come from
     `pr open` and `pr evidence`, which use kore's origin. An app pull request
     needs neither. This is a standing exception to the Merge rule, which
     requires evidence for the head.
   - **Hostname claims.** The claims are checked against kore's manifests, with
     the kore CLI.
   - **Identity.** The identity check, `mise run identity-check`, proves that
     kore's rendered output is identical. It runs only in kore.
   - **Guardrail changes.** The guardrail inventory is kore's
     `.claude/guardrails.yaml`.
   - **Expand step.** The check resolves the expand step named by
     `--expand-step` on kore alone. In the first slice, app mode does not resolve
     a step in another repository.
   - **Charter.** The protected charter files, such as the delivery-loop records
     named above, are kore's. The owner's review applies to them only.
   - **Self-change.** The loop's self-change challenge governs changes to the
     loop's own process in kore. An app repository does not change that process.
6. **Pattern gate.** In app mode the gate reads the declaration only. The
   declared pattern must parse as one valid pattern. The judge does not compare
   the diff with the pattern, because the pattern hints read kore paths. The
   report lists the missing comparison as unverified. App hints are written only
   when a later ticket asks for them.
7. **Ledger.** App mode writes no ledger event. The ledger keys events by pull
   request number only, so a pull request of an app could collide with a pull
   request of kore that has the same number. A follow-up adds a `repo` field to
   the ledger event. It does not start before
   [Land an app pull request through queue merge](https://github.com/corekraft/kore/issues/3582)
   lands.
8. **Where the tickets live.** Tickets for an app stay in `corekraft/kore`, with
   the label `product-ship-an-app`. An app pull request names its ticket with the
   line `Refs corekraft/kore#<n>`.
9. **Landing before the ruleset.** Until
   [Declare the main branch ruleset of undercurrent](https://github.com/corekraft/kore/issues/3586)
   is applied, the judge may land only the route's own pull requests of the
   undercurrent repository: the template and AGENTS.md, the check workflow, the
   full workflow and the ruleset. On 2026-12-07 no ruleset existed and the rules
   on main were empty, so nothing stopped a direct push. A landing by the judge
   is not a direct push. No app ticket lands until the ruleset is applied and
   `gh api repos/corekraft/undercurrent/rules/branches/main` lists its rules.
   An admin of the repository applies the ruleset with one call, in a clone of
   the app on main: `gh api -X POST repos/corekraft/undercurrent/rulesets --input .github/rulesets/main.json`.
   No factory App token applies it, because none holds administration. The
   `harness ruleset sync` command, run in the kore checkout, does not apply it,
   because the kore ruleset requires checks that the app does not run.

## Consequences

- A pull request of an app repository is judged on the four checks of the
  Decision. Its report names each check it could not run, so a reader sees every
  gap.
- The full-run exception ends on its own, when the workflow file reaches the
  default branch. No later edit to this record is needed.
- The queue's gh login dispatches the app's full run. This record does not prove
  that dispatch. [Prove the queue's gh login dispatches full.yml in corekraft/undercurrent](https://github.com/corekraft/kore/issues/3635)
  does.
- The ledger's `repo` field, named in the Decision, is a follow-up to file. It
  is not part of the first slice.
