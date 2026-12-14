---
status: accepted
scope: platform
summary: Refines "Guardrails change automatically and activate with approval", "Recommended decisions go to an advisor, reserved decisions to the owner" and "Product scope and architecture reach the owner as researched, challenged briefs". The owner keeps a short charter of hard limits and one goal. Inside the charter, the loop decides, merges, proves, activates local flags and changes its own process without the owner. It keeps or reverts each change to its own process by the goal.
date: 2026-12-04
last-verified: 2026-12-04
---

# ADR 0215: The delivery loop improves itself inside an owner charter

Source: [`infra/plans/12-self-improving-loop.md` § Purpose](../../infra/plans/12-self-improving-loop.md#purpose)

Refines: [Product scope and architecture reach the owner as researched, challenged briefs](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md), [Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md) and [Guardrails change automatically and activate with approval](../domains/factory/decisions/0080-guardrails-change-freely-activate-with-approval.md)

## Status

Accepted on 2026-12-04 by the owner, in an untagged comment on PR #3267:
["Approve. I accept "The delivery loop improves itself inside an owner charter"."](https://github.com/corekraft/kore/pull/3267#issuecomment-7414058312)

Refined on 2026-12-05 by [The owner keeps only money](0222-the-owner-keeps-only-money.md): the
owner keeps only money and the stop.

## Context

The owner wants the loop to deliver and improve itself without the owner's
attention. On 2026-12-04 the tracker showed that the owner is the bottleneck:

- 36 open `shape:decision` issues waited on the owner. Many of them asked in
  what order to run proofs, or how to name a constant.
- Several briefs asked the same question again: #3253 and #3255, #3254 and
  #3256, #3126 and #3138. Some briefs argued for a second round about whether
  the question was a one-way door.
- Of the last 300 closed issues, 137 were `product-factory`. No other product
  closed more than 7.
- The reserved matcher uses broad patterns. A brief that names a flag, a
  merge, an identity or a nightly run goes to the owner. This occurs even
  when the brief asks only for an order.

[Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md) keeps the advisor's own files, guardrail modes and flag activation
with the owner, in both directions. Thus the loop cannot change how it
decides, and every improvement to the loop waits for the owner. This ADR
moves that boundary. The owner keeps a fixed charter. The loop gets
everything inside it.

## Decision

### The charter

The charter is this section. Only the owner changes it. The loop never
edits it, and a change to it never takes a default.

1. **Hard limits.** These stay with the owner, as one-way doors that never
   default:
   - Destruction of data, and any gate that protects retained data.
   - Credentials and identities: create, grant, rotate or revoke.
   - Spend, accounts, sign-ups and external services.
   - An action outside the repository that a revert cannot undo. Examples
     are an entry in a public transparency log, a published package or
     release, and an email.
   - Turning a flag on in a production environment ([vps v1 is every applicable flag proven live, one per run, from release locks](0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md)).
   - The Safety section of `AGENTS.md`, and this charter.
   - The code that measures the goal, and the matcher patterns for these
     hard limits. The loop can add a pattern, but only the owner removes or
     narrows one. Thus the loop cannot change the score that measures it,
     or route a hard limit away from the owner.
2. **The goal.** The loop measures itself by one primary metric: product
   outcomes closed per week. A product outcome is an issue with a product
   label other than `product-factory` that closes on a recorded outcome or a
   merge. Two guard metrics must not get worse. The first is owner
   interrupts per week, with a target of at most 3. The second is the
   factory share of work in flight, with a limit of 30 percent.
3. **The stop.** The owner can write an untagged `hold all` on the
   owner-items issue. It stops every default and every change that the loop
   makes to its own process. They stay stopped until the owner writes
   `resume`. The owner can revert any change
   that the loop made. A revert of a loop change counts against the loop's
   next idea.

### Inside the charter

The rules below are the loop's to change, by the process in rule 4.

1. **Routing.** A question that touches a hard limit goes to the owner. Every
   other question goes to the advisor ([Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)) or, as a brief, takes its
   default on silence after 24 hours ([Product scope and architecture reach the owner as researched, challenged briefs](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md)). Product scope and
   architecture take a default too, unless they touch a hard limit.
2. **Briefs.** A question has at most one open brief. A re-filed brief closes
   the brief that it replaces (`decision post brief --supersedes`). A brief
   gets at most two challenger rounds. After the second round, the latest
   verdict stands.
3. **Factory budget.** At most 30 percent of the work in flight is
   `product-factory`. A product ticket on the critical path starts before a
   factory ticket.
4. **The loop changes its own process.** The loop's process is its role
   definitions and tiers, the advisor's router and matcher, its budgets, its
   schedules and its harness flags in `local`. A change to it is a harness
   idea with a primary metric and a window ([Each harness idea is measured on a primary metric only it moves](../domains/factory/decisions/0119-each-harness-idea-is-measured-on-a-primary-metric-only-it-moves.md)). Two sessions on
   different models must agree before the change merges: its author and a
   challenger. Goal-check ([Goal check decides an idea's outcome from observed evidence](../domains/factory/decisions/0189-goal-check-decides-an-idea-s-outcome-from-observed-evidence.md)) keeps the change when its metric moves as
   expected and the goal does not get worse. Automatic revert removes the
   change when its metric or the goal gets worse.
5. **Guardrails.** The loop may move a guardrail from audit to enforce when
   its audit window shows no false positive. Only the owner moves a guardrail
   from enforce to audit, or removes it. This refines [Guardrails change automatically and activate with approval](../domains/factory/decisions/0080-guardrails-change-freely-activate-with-approval.md).
6. **Merge.** A change that the judge approves, with a green `full` run for
   its head and evidence for its head ([Every pull request carries evidence tied to its head commit](0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)), merges without the owner.
   A change to a file that the charter protects needs the owner's review.
7. **Live proof and activation.** A scheduled run on kore-agents proves the
   flags that wait for local proof, and records each outcome. After a
   confirmed outcome, the loop runs `harness flag activate` for `local`. It
   also runs it for each non-production environment that accepts a
   clearance of local proof ([Local proof clears a flag for every non-local environment](../domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)).
   A failed run files an issue that names the cause.
8. **Triage.** A scheduled triage session labels each `needs-triage` issue
   with its shape and product. It sends an issue to the owner only when the
   issue touches a hard limit.
9. **Scorecard.** Each week the loop writes the goal, the guard metrics, its
   kept and reverted ideas and the open hard-limit questions into the
   owner-items issue. The scorecard is the owner's normal view of the loop.
   Goal-check reads the same numbers.

## Sentences this ADR replaces

- [Guardrails change automatically and activate with approval](../domains/factory/decisions/0080-guardrails-change-freely-activate-with-approval.md): "Turning it to enforce needs a person's approval." Rule 5 of
  Inside the charter replaces it.
- [Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md): the reserved entries for the advisor's own definition, tier,
  router, matcher and digest. Rule 4 of Inside the charter replaces them. The
  hard-limit patterns stay with the owner.
- [Product scope and architecture reach the owner as researched, challenged briefs](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md): "Product scope and architecture are reserved, as one-way doors."
  Rule 1 of Inside the charter replaces it.
- [Product scope and architecture reach the owner as researched, challenged briefs](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md): "Everything else reserved (...) is a one-way door by
  definition." Only the hard limits of the charter stay one-way doors. Rules
  4, 5 and 7 of Inside the charter cover the advisor's own files, guardrail
  moves to enforce and flag activation outside a production environment.

Each older ADR has a dated note that points here.

## Consequences

- The reserved list of [Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md) shrinks to the hard limits. The advisor's own
  files leave the reserved list, and rule 4 of Inside the charter covers them.
- The owner's attention goes to hard-limit questions and the weekly
  scorecard. A question outside the hard limits that reaches the owner is a
  defect of the loop, and the scorecard counts it.
- `AGENTS.md` points to this charter from "It just works" and from "Audit
  before enforce". Its Safety section does not change.
- The loop can make a wrong local change that stays until goal-check reads its
  window. The window, the automatic revert and the owner's stop limit that
  cost. A wrong change never reaches a production environment without the
  owner.
- The loop builds the rules inside the charter as one epic of tickets. Each
  rule takes effect behind its own flag. After the owner accepts this ADR,
  the loop activates each flag by rule 7 of Inside the charter.
