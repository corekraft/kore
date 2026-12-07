---
status: proposed
scope: platform
summary: Refines ADR 0223: a default hold label and a charter review need no decision page, and with the owner page gate on an incomplete brief stays out of the written inbox block.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0231: The page gate has two exceptions and withholds incomplete briefs from the inbox block

Source: [`infra/plans/12-self-improving-loop.md` § Purpose](../../infra/plans/12-self-improving-loop.md#purpose)

Refines: [ADR 0223](0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md)

## Status

Proposed by the owner-page-gate work (issue #3459, item 3). The owner has not
decided these exceptions. The judge records the decision.

## Context

ADR 0223 rule 5 says: no page, no owner. The factory does not route an item to
the owner without a published page. The owner page gate enforces this rule
behind the `owner-page-gate` flag.

Two cases do not fit the rule. First, `decision default` adds the
`decision:one-way-wait` label to stop a default on silence. The label must exist
even when no page exists. Second, a charter review is a pull request. A pull
request has no decision page.

The rule also leaves open a brief that lacks fields. Such a brief cannot give the
owner a page that answers its question.

## Decision

1. **A default hold label needs no page.** `decision default` adds
   `decision:one-way-wait` to a decision it cannot default. The label stops the
   default from closing the decision on silence. The gate does not withhold the
   label. It reports a missing or stale page on stderr and in the ledger.
2. **A charter review needs no page.** A charter review is a pull request. A
   pull request has no decision page. The gate covers the owner decision items
   that ADR 0223 names. It does not cover a charter review.
3. **An incomplete brief stays out of the inbox block.** With the
   `owner-page-gate` flag on, `decision inbox` omits each incomplete brief from
   the block written to the owner-items issue. It names the omitted
   numbers in one line. That line says the factory must complete the brief. The
   printed inbox and its `--json` still show the brief with its missing fields.
   With the flag off, the command writes the same block as before.

## Consequences

- A default hold stays visible in the ledger and on stderr. The owner can find
  a decision that the default would have closed.
- A charter review stays outside the gate, as before.
- The factory completes an incomplete brief before the owner sees it. While the
  flag is on, the owner block has no incomplete row. `decision approve-all`
  reads only the one-way rows it lists.
- The inbox block header still counts every incomplete brief. It can read
  `incomplete 0` while those briefs wait for the factory. The withheld line
  names them.
