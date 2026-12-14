---
status: accepted
scope: platform
summary: Refines "Product scope and architecture reach the owner as researched, challenged briefs" and "The owner keeps only money". An item that waits on the owner carries a published, self-contained HTML page that states its intent, draws the change, lays out each option with its consequences and gives the exact reply; an item without one does not reach the owner.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0223: Every owner decision comes as a self-contained page with intent, diagrams and options

Source: [`infra/plans/12-self-improving-loop.md` § Purpose](../../infra/plans/12-self-improving-loop.md#purpose)

Refines: [Product scope and architecture reach the owner as researched, challenged briefs](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md) and [The owner keeps only money](0222-the-owner-keeps-only-money.md)

## Status

Accepted by the owner in session on 2026-12-06: "for every item that needs
my decision. i need Break this down further for me with diagarams, self
contained html and the intent as well as my options", and "applies to all
open existing issues and moving forward. needs to be part of the factory".

## Context

[Product scope and architecture reach the owner as researched, challenged briefs](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md) sends the owner researched, challenged briefs, and [The owner keeps only money](0222-the-owner-keeps-only-money.md) narrows
what reaches the owner to money and the charter. The briefs that do reach the
owner are long markdown on an issue. Brief #3280 ran to about 2,000 words with
no picture, and the owner's one-line answer to it was read as no answer. A
brief written for the factory's own checks is not a page the owner can decide
from at a glance.

## Decision

1. **Every item that waits on the owner carries a decision page.** An item
   waits on the owner when it is routed to the owner by any path: a one-way
   brief, the `decision:one-way-wait` or `ready-for-human` label, a charter
   review, or a mention on the owner-items issue.
2. **The page is one self-contained HTML file.** It loads nothing from the
   network: styles are inline and diagrams are inline SVG. It opens offline
   from a download.
3. **The page holds, in order:** the question in one line with the
   recommendation and its cost; the intent, which says why the owner is asked
   and what the system is trying to achieve; at least one diagram of the state
   today and the state after the decision; each option with what it gains,
   what it costs and whether it can be undone, the recommended one marked;
   and the exact reply the owner gives for each option, then the evidence
   links. Plain words: a term the owner has not used is explained where it
   appears.
4. **Pages are published from the `owner-pages` branch** to
   `https://corekraft.github.io/kore/decisions/<issue>.html`, with an index
   of the open ones. The issue links its page, and the page links its issue.
   The branch holds only pages; it is not code and takes no pull request.
5. **No page, no owner.** The factory does not route an item to the owner, or
   leave one with the owner, without a published page that matches the
   item's current question. When the question changes, the page changes with
   it. The weekly scorecard lists open owner items that have no page.
6. **Existing items are backfilled.** Every open item that still waits on the
   owner after [The owner keeps only money](0222-the-owner-keeps-only-money.md)'s rerouting gets its page.

## Consequences

- The owner decides from the page and replies on the issue. The markdown
  brief stays on the issue for the factory's challengers and readers.
- Writing a page is part of the cost of asking the owner, which is one more
  reason for the factory to decide what it can itself.
- The pages are public, as the repository and its issues already are. A page
  never carries a secret or a credential.
- The factory owns the tooling: a renderer and checker for pages, the routing
  gate of rule 5 and the scorecard line. Until they land, pages are written by
  hand to the same standard; `decisions/3280.html` on `owner-pages` is the
  reference.
