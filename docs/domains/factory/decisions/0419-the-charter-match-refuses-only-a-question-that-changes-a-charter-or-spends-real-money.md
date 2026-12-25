---
status: accepted
summary: Refines "The delivery loop improves itself inside an owner charter": the charter match refuses a question only when it changes a charter or spends real money. When the text is not clear, the match still refuses. Accepted by the owner on 2026-12-25.
date: 2026-12-25
last-verified: 2026-12-25
---

# ADR 0419: The charter match refuses only a question that changes a charter or spends real money

Refines: [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md)

## Status

Accepted by the owner on 2026-12-25.

## Context

The charter match of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) refused questions for a single word. On 2026-12-18 the match refused a flag-service design question. That question changed no charter and spent no money. The match also refused a question that named money only in a negated form. The owner-main decision on the flag-service question is on its ticket.

## Decision

The charter match refuses a question in two cases only:

1. The question changes a charter, which is the owner's stop, a hard limit or the owner's charter.
2. The question spends real money.

A money word that a negation word directly precedes is not spending. When the text is not clear, the match still refuses.

The owner keeps the right to narrow or remove any match pattern. The loop does not change the pattern set beyond this record.

## Consequences

- A question that the match refuses goes to the owner, as before.
- A question that changes no charter and spends no money reaches the advisor.
- Rule 1 of the charter in [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) still holds. Only the owner removes or narrows a hard-limit pattern. This record is the owner's narrowing.
