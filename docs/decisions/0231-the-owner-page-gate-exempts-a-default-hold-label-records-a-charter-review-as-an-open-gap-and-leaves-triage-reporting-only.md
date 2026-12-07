---
status: proposed
scope: platform
summary: Refines Every owner decision comes as a self-contained page with intent, diagrams and options. A default hold label needs no page, a charter review is an open gap, triage only reports the page state, an incomplete brief stays out of the inbox block, and an unreadable page withholds only its own item.
date: 2026-12-07
last-verified: 2026-12-07
---

# ADR 0231: The owner page gate exempts a default hold label, records a charter review as an open gap, and leaves triage reporting only

Source: [Every owner decision comes as a self-contained page with intent, diagrams and options](https://github.com/corekraft/kore/issues/3459)

Refines: [Every owner decision comes as a self-contained page with intent, diagrams and options](0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md), rule 5 ("No page, no owner")

## Status

Proposed. The author and a challenger on a different model decide it, under
[The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
rule 4. They decide it before it merges. The owner does not decide it.

The `owner-page-gate` flag stays off. The flag turns on after an audit window
with no false positive. [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
rule 5, requires that window. Issue #3459 says the same. An earlier note said
that the flag needs no window. That note was wrong.

## Context

Rule 5 of [Every owner decision comes as a self-contained page with intent, diagrams and options](0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md)
sets the rule. The factory does not route an item to the owner without a published page.
The owner page gate enforces that rule behind the `owner-page-gate` flag.

The rule does not settle three cases. First, `decision default` adds the
`decision:one-way-wait` label to stop a default on silence. The label must exist
even when no page exists.

Second, a charter review is a pull request. No tool gives a pull request a page
today.

Third, triage moves an item to `ready-for-human`. That label queues the item for
a page. The inbox and `decision ask` put the question in front of the owner. The
gate belongs there.

## Decision

1. **Triage only reports the page state.** Triage reads the page state
   before it sets `ready-for-human`. It records the state as a
   `decision.page-warned` ledger event and reports it on stderr. It adds `ready-for-human` and removes
   `ready-for-agent`, as before, with the flag on or off. A queue label is
   not a route to the owner, so rule 5 does not apply to it. The inbox and `decision ask` keep the gate.
2. **A default hold label needs no page.** `decision default` adds
   `decision:one-way-wait` to a decision it cannot default. The label stops the
   default from closing the decision on silence. The gate does not withhold the
   label. The gate reports the page state on stderr and in the ledger.
3. **A charter review is an open gap, not an exception.** A charter review is a
   pull request, and no tool gives a pull request a page today. Rule 1 names the
   owner decision items. Rule 1 belongs to
   [Every owner decision comes as a self-contained page with intent, diagrams and options](0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md).
   The gate does not cover a charter review until someone decides and builds a
   page for it.
4. **An incomplete brief stays out of the inbox block.** With the flag on,
   `decision inbox` omits each brief that lacks fields from the block it writes.
   It names the omitted numbers in one line. The line says that the factory must
   complete the brief. A brief with a hold label stays in the block when its page
   is current. Otherwise the gate withholds it.
5. **An unreadable page withholds only its own item.** With the flag on, the gate
   withholds one item when it cannot read that item's page. It names that item in
   one line. The line tells the factory to fix the read. The other rows and the digest are still
   written. `decision ask` still refuses on an unreadable page.
6. **The header counts what the block withholds.** The header of the inbox block
   gains `withheld <n>` when the block withholds a row. The block never says that
   no decision waits while it withholds a row.
7. **The inbox lists the items that have no current page.** Whatever the flag,
   `decision inbox` prints under the inbox the open items labelled
   `ready-for-human` or `decision:one-way-wait` that have no current page. The
   list appears on stdout as `#number (label)`. In `--json` it appears as `withoutPage`, which is `null` when the read fails.
   The block does not contain the list. The product lead starts the decision-page role for
   each item in the list.

## Known limits

- A publish of the same content clears `stale`. The page writer confirms that
  the page matches the question when it publishes.
- `decision ask` posts its question as a comment. An edit time of the issue body
  therefore cannot show that an older page does not match a question posted
  later.

## Consequences

- With the flag off, stdout and `--json` gain page lines and the list of rule 7.
  The block gains page lines and a stale mark on a stale page. The block is
  otherwise the same.
- A default hold is visible in the ledger and on stderr. The owner reads neither.
  The list of rule 7 is how a held item without a page reaches the factory.
- The factory finishes an incomplete brief before the owner sees it. While the flag is
  on, the block has no unheld incomplete row. `decision approve-all` reads only
  the rows it lists.
- Turning the flag on needs the audit window that
  [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
  rule 5, requires. The window must show no false positive.
