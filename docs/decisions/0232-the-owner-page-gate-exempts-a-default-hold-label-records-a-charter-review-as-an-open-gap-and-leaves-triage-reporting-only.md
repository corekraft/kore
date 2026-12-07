---
status: proposed
scope: platform
summary: Refines Every owner decision comes as a self-contained page with intent, diagrams and options. A default hold label needs no page, a charter review is an open gap, triage only reports the page state, an incomplete brief stays out of the inbox block, an unreadable page withholds only its own item, and a failed page listing stops the inbox.
date: 2026-12-07
last-verified: 2026-12-07
---

# ADR 0232: The owner page gate exempts a default hold label, records a charter review as an open gap, and leaves triage reporting only

Source: [Every owner decision comes as a self-contained page with intent, diagrams and options](https://github.com/corekraft/kore/issues/3459)

Refines: [Every owner decision comes as a self-contained page with intent, diagrams and options](0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md), rule 5 ("No page, no owner")

## Status

Proposed. The author and a challenger on a different model decide it, under
[The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
rule 4. They decide it before it merges. The owner does not decide it.

The `owner-page-gate` flag stays off. The flag turns on after an audit window
with no false positive. [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
rule 5, requires that window. The source issue,
[Every owner decision comes as a self-contained page with intent, diagrams and options](https://github.com/corekraft/kore/issues/3459),
says the same. An earlier note said that the flag needs no window. That note
was wrong.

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
   one line. The line tells the factory to fix the read.

   The other rows and the digest are still written. `decision ask` still refuses
   on an unreadable page. The listing of the pages is one read for all items.
   Rule 9 covers it.

6. **The header counts what the block withholds.** The header of the inbox block
   gains `withheld <n>` when the block withholds a row. The block never says that
   no decision waits while it withholds a row.
7. **The inbox lists the items that have no current page.** Whatever the flag,
   `decision inbox` prints under the inbox the open items labelled
   `ready-for-human` or `decision:one-way-wait` that have no current page.

   With the flag on, the list also names each item that the block withholds. The
   cause is a missing page, a stale page or an incomplete brief. The label of the
   item does not matter. The list marks each incomplete brief. A researcher must
   complete such a brief before a page can exist.

   The list appears on stdout and, in `--json`, as `withoutPage`. The block does
   not contain the list.

   The product lead runs `decision inbox --dry-run` before it picks its next
   work. It takes the items of its own product. The factory lead also takes the
   items with no product label. The lead starts a researcher for an incomplete
   brief. It starts the decision-page role for each other item.

8. **An item with an unreadable page is not in the list.** The inbox does not
   know that such an item has no page. It names the item and the cause on stderr.
   `--json` gives them in `unknownPage`.

   An incomplete brief with no hold label is different when the flag is on. The
   gate withholds it without a page read, so the list names it.

9. **A failed page listing stops an enforcing inbox.** When `decision inbox`
   cannot list the pages on `owner-pages`, it cannot tell which items have a
   page. With the flag on, it exits 1, names the cause and writes nothing.

   With the flag off, it warns on stderr and writes the inbox with no page line.
   In that run, `withoutPage` and `unknownPage` are `null`.

10. **The audit window sees each incomplete brief.** The flag would leave some
    incomplete briefs out of the block. With the flag off, `decision inbox`
    records a `decision.page-warned` event for each of them. A dry run and a run
    with a failed listing record none.
11. **The inbox does not gate the owner-items issue.** The issue
    [Lane run: owner items](https://github.com/corekraft/kore/issues/1923) has
    the `shape:decision` label. It holds the inbox block and asks the owner no
    question.

    `decision inbox` does not read a page for it, warn for it or record an event
    for it. It does not withhold the issue. No withheld line and no list of rule
    7 names it. Its row stays in the block. `decision ask` keeps the gate for a
    question on that issue, because such a question is for the owner.

## Known limits

- A publish of the same content clears `stale`. The page writer confirms that
  the page matches the question when it publishes.
- `decision ask` posts its question as a comment. An edit time of the issue body
  therefore cannot show that an older page does not match a question posted
  later.

## Consequences

- With the flag off, stdout and `--json` gain page lines, the list of rule 7 and
  the `unknownPage` field. The block gains page lines and a stale mark on a stale
  page. The block is otherwise the same.
- A default hold is visible in the ledger and on stderr. The owner reads neither.
  The list of rule 7 is how a held item without a page reaches the factory.
- While the cause of a failed listing stays, each run with the flag on exits 1.
  The inbox block then keeps its last content.
- A lead takes an item only when it runs the inbox. No timer starts the roles.
- The factory finishes an incomplete brief before the owner sees it. While the flag is
  on, the block has no unheld incomplete row, other than the row of the
  owner-items issue. `decision approve-all` reads only the rows it lists.
- Turning the flag on needs the audit window that
  [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
  rule 5, requires. The window must show no false positive.
