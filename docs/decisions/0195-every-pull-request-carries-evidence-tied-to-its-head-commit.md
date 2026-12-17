---
status: accepted
scope: platform
summary: A pull request shows its change run, a diagram of what changed and the proofs of its guarantee, made by a local tool for the head commit and bound to it by a commit status and a digest; the judge refuses one without it, starting in audit, and this evidence is what lets a two-way door merge without the owner.
date: 2026-11-28
last-verified: 2026-11-30
---

# ADR 0195: Every pull request carries evidence tied to its head commit

Source: [`infra/plans/18-product-lanes.md` § Step 7](../../infra/plans/18-product-lanes.md#step-7-evidence-on-every-pull-request)

## Context

The owner wants two-way-door changes to merge without being asked, and to
gather their outcomes. That is safe only if every pull request shows, without
anyone asking, that the change does what it says. Agents report their own
readiness, and a self-report is not proof.

## Decision

- **Every pull request has an `## Evidence` section** with three parts, sized
  to the ticket's shape:
  - **Run:** the change exercised, with its real output.
  - **Diagram:** what changed and where it sits, as Mermaid, before and after
    when a flow's shape changes.
  - **Proof:** the tests that assert the guarantee, named and failing without
    the change, and for a live-proof ticket its recorded outcome.
- **A part is never silently absent.** It is present, or skipped by a stated
  line the judge checks ("Diagram: skipped, no structure or flow changed").
- **The profile comes from the shape label, else the safety pattern.** A
  contract shows a byte-identical render; an implementation its tests and a
  run with the flag on, as rendered output or an integration test, never a
  cluster; a live proof its recorded outcome on kore-vps; a decision its
  brief. A docs-only change states its diagram skip unless it changes a
  structure or a flow; full.yml static-checks runs its `kb-check --strict`, dispatched once per landing by harness queue merge (refined
  2026-11-30, below). This does not lift AGENTS.md's
  rule that a cluster-facing no-behaviour-change needs a live run before
  merge; that run goes to kore-vps.
- **A tool made it, locally, for the head commit,** never paid CI and never
  the author's pasted text. A new `pr evidence` harness command runs the commands the
  writer names itself, in a clean checkout of the head commit, and refuses a
  command that reaches a cluster or that the guard would refuse. It runs the
  named tests at the merge base with only the test files applied and shows
  their failure output, so the judge sees they fail for the right reason. It
  scans everything it posts with the repository's secret scan, since the
  repository is public.
- **Evidence is bound to its commit by a GitHub commit status,**
  `kore/evidence`, on the head SHA, carrying a digest of exactly what the
  section shows. A new push has no status, so old evidence is stale by
  itself. The status is not a required check on main; the judge enforces it.
  A guard hook refuses a status posted any other way.
- **The judge refuses** a pull request whose evidence is missing, stale or
  does not match its profile. That check, `judge-evidence`, and the guard
  hook both land in audit. Each turns to enforce only through
  `guardrail request` and a person's approval, as
  [Guardrails change automatically and activate with approval](../domains/factory/decisions/0080-guardrails-change-freely-activate-with-approval.md)
  requires, after 20 consecutive audited pull requests whose every would-be
  refusal the advisor confirmed as real.

## Consequences

- Evidence, not the owner's review, is what lets a two-way door merge.
- The owner's digest links each merged change's evidence.
- A diagram explains a change; it never stands in for a run or a proof.
- "Never a cluster" means an implementation's run is rendered output or an
  integration test with its flag on, with no cluster, because live runs belong
  on kore-vps ([Live proofs run on kore-vps, top cross-domain products first](0194-live-proofs-run-on-kore-vps-top-outcomes-first.md));
  AGENTS.md's live run before merge for a cluster-facing no-behaviour-change
  still applies, on kore-vps.
- `pr check` reports missing or stale evidence after every push, so whoever
  pushes, a writer or a lead merging main, reruns the tool.
- Screenshots are not evidence for now: GitHub offers no supported way to put
  an image into a pull request body from a tool.
- The owner sees the two enforcement approvals as one batch in the decision
  inbox.

## Refinement, 2026-11-30: kb-check runs in CI only

A docs-only change no longer needs a local `kb-check` run in its Run part.
Each writer ran `kb-check --strict` by hand before `pr open`, taking about
one CPU for three minutes each, and that was the heaviest load on
kore-agents with two lanes running; writers queued behind one another's
runs. full.yml static-checks runs `mise run kb-check -- --strict`, dispatched
once per landing by harness queue merge, which lands only on a green full run,
so the local run checked nothing the merge gate does not. `pr evidence` still
needs a `--run`, and the judge reads full.yml's full job, which needs
static-checks, for the kb-check result. The cost is later feedback: a writer
learns of a kb-check finding after the push.

## Refinement, 2026-12-10: a status carries across a clean merge of main

Behind the `verdict-carry` flag, which is off, the exact-head rule for the
`kore/evidence` status and its profile has one exception: a status given on an
earlier head counts for a later head when a merge of main alone left the pull
request's own change the same. With the flag off, the status must match the
exact head, as above. The carry posts no status and reads only. The tests and
the carry's reasons are in [The judge carries a verdict across a clean merge of main, read at merge time](../domains/factory/decisions/0250-the-judge-carries-a-verdict-across-a-clean-merge-of-main-read-at-merge-time.md).
