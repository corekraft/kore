---
status: accepted
scope: platform
summary: Refines "Every owner decision comes as a self-contained page with intent, diagrams and options". A decision page shows its finished research results and why the recommendation beats each other option, asks the owner only about money, and is rendered from structured content by one template, so no author writes HTML.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0229: An owner decision page shows finished research and is rendered from content

Source: [`infra/plans/12-self-improving-loop.md` § Purpose](../../infra/plans/12-self-improving-loop.md#purpose)

Refines: [Every owner decision comes as a self-contained page with intent, diagrams and options](0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md)

## Status

Accepted on 2026-12-06. The owner asked for pages that carry "details to
breakdown the decision, rationale, research results and recommendation
justification", was shown the changes below and answered "go".

## Context

[Every owner decision comes as a self-contained page with intent, diagrams and options](0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md) asks a page for evidence links, not for research results. The first
page, for #3280, was published before its provider check had run. It told the
owner that three bucket settings could not be undone. The check then showed
that only one of them is fixed, and that none of the three is a money question.

[Every owner decision comes as a self-contained page with intent, diagrams and options](0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md) also has an author write HTML that a tool then checks. Seven
challengers of that checker, one on #3491 and six on #3595, each found a page
that our parser accepted and a browser read differently.

## Decision

1. **A page shows its research results.** Each finding has its result, its
   source and the date the source was read. A finding that only a live run can
   settle is marked unproven.
2. **No page is published while its research is unfinished.** The item stays
   with the factory until then.
3. **A page justifies its recommendation.** It gives the reasons for the
   recommended option and the reason each other option loses.
4. **A page asks only about money.** The factory decides the rest first
   ([The owner keeps only money](0222-the-owner-keeps-only-money.md)), and the page lists what it
   decided. Where a factory choice can change the bill, the owner is asked for
   a spending ceiling.
5. **A page is rendered, not written.** Its author writes structured content.
   One renderer escapes every value and writes the fixed template and its
   diagrams. This replaces the HTML check that [Every owner decision comes as a self-contained page with intent, diagrams and options](0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md) leaves to the factory.

## Consequences

- There is no author HTML to parse, so the checker and its rounds end.
- A page can show only what the template supports. A new kind of content is a
  change to the renderer.
- The #3280 page is rewritten to this standard, by hand until the renderer
  lands.
