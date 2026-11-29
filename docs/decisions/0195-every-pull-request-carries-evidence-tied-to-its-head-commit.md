---
status: proposed
summary: A pull request shows its change run, a diagram of what changed and the proofs of its guarantee, produced by a tool run locally for the head commit, and the judge refuses one without it; this evidence is what lets a two-way door merge without the owner.
date: 2026-11-28
last-verified: 2026-11-28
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
- **By shape:** a contract shows a byte-identical render; an implementation
  its tests and a run with the flag on in a scratch environment; a live proof
  its recorded outcome; a decision its brief.
- **Evidence is produced by a tool run locally for the head commit,** not by
  paid CI. Text the author
  pastes is not evidence, and a new push makes old evidence stale.
- **The judge refuses** a pull request whose evidence is missing, stale or
  does not match its shape.

## Consequences

- Evidence, not the owner's review, is what lets a two-way door merge.
- The owner's digest links each merged change's evidence.
- A diagram explains a change; it never stands in for a run or a proof.
