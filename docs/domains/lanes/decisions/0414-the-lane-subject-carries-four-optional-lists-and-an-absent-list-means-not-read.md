---
status: accepted
scope: domain
summary: The lane subject carries four optional lists, current work, blockers, asks and pull requests, each shaped as a total and items. An absent list means that Lanes did not read its source. A list with a total of 0 means that Lanes read it and found none. A present list needs fieldsReadAt, and the item titles keep 80 characters.
date: 2026-12-25
last-verified: 2026-12-25
---

# The lane subject carries four optional lists, and an absent list means not read

Source: [The decision on the sources of the lane fields](https://github.com/corekraft/kore/issues/7528#issuecomment-7999191023)

Ticket: [feat(lanes): the lane subject carries current work, blockers, asks and pull requests](https://github.com/corekraft/kore/issues/8727)

## Context

The lane subject tells the Undercurrent screen what each product is doing. It
held the goal of a product and five station counts, but nothing that says what
work is under way, what blocks it, what it asks of a person, or which pull
requests are open. The source of each of these fields is set by the advisor
decision that the source link names. Undercurrent must tell two states apart:
a source that Lanes did not read, and a source that Lanes read and found empty.
A screen that shows both as none would say that a product has no blocker while
Lanes never looked.

## Decision

- The lane subject gets four optional lists: currentWork, blockers, asks and
  pullRequests. Each list has the shape total and items. An item has a title and
  a link. A blocker also has the link of its blocking issue and its product.
- An absent list means that Lanes did not read its source. A list with a total
  of 0 means that Lanes read the source and found no item. Undercurrent shows
  these two states differently.
- When one of the four lists is present, fieldsReadAt is required. It is the UTC
  time at which Lanes read the sources.
- The limits are 10 current work items, 10 pull requests, 5 blockers and 5
  asks. A list that is cut keeps its true total.
- The item titles keep 80 characters. The request title keeps 120 characters,
  as the record [A lane subject request title holds 120 characters, and every
  other snapshot text keeps its limit](https://github.com/corekraft/kore/blob/main/docs/domains/undercurrent/decisions/0357-a-lane-subject-request-title-holds-120-characters-and-every-other-snapshot-text-keeps-80.md)
  says.
- When the body is over 16 KiB, Lanes cuts requests first, then list items.
- The field writers is left out of the subject. No source for it is decided.

## Reason

- An absent list is the only honest value for a source that was not read. An
  empty list reads as none, which is false while the source is unread.
- A total next to the items lets the screen say that more exist than are shown,
  without the body carrying them all.
- Requiring fieldsReadAt makes the age of each list visible. The screen can show
  that a list is old, instead of treating it as current.
- Keeping the item titles at 80 characters matches the other snapshot text, so
  the screen needs no second limit.
