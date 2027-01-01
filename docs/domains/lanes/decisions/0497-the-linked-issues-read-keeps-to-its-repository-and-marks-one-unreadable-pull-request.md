---
status: accepted
scope: domain
summary: The linked issues read keeps only the linked issues of the repository it reads, and marks a pull request unreadable when its list is cut or a linked issue lies in another repository or has no repository name.
date: 2027-01-01
last-verified: 2027-01-01
---

# The linked issues read keeps to its repository and marks one unreadable pull request

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): the linked issues read keeps to its repository and marks one unreadable pull request](https://github.com/corekraft/kore/issues/9421)

## Context

A read of the linked issues of open pull requests. A cut list from GitHub used
to refuse the whole read with 503. Examples are over 20 linked issues or over
50 labels. So one pull request hid the others.

## Decision

- The answer holds each pull request with the field `unreadable`. An unreadable
  pull request has an empty issues list.
- A pull request is unreadable in three cases. Its issue list is cut, or a
  linked issue lies in another repository, or a linked issue has no repository
  name.
- The other pull requests stay in the answer.
- Lanes keeps only the linked issues of the repository it reads.

## Reason

- Fail closed. One unreadable pull request does not hide the others, and an
  empty list of an unreadable pull request does not read as no issue.

## Consequences

- The answer has a new public field.
- The `GET /pull-requests/linked-issues` route answers 200 with `unreadable`
  instead of 503 when one pull request is cut.
