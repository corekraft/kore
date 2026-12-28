---
status: accepted
summary: For one ticket of a marked agent sandbox, its source also holds the files directly below the sandbox image folder, and only two of them, the relay and its test, may leave the service. Every other path is refused, a reader reads the result before it is public, and the pull request gates stay.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0428: One ticket of a marked agent sandbox may bring out two image files of the relay, and no other code

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [`ADR 0425: The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files`](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md).
  It refines that record for one ticket only. Each other ticket keeps the design of that record.

## Context

The first ticket of a marked agent sandbox gets only `docs/` of `main`, and only
Markdown below `docs/` may leave. A ticket that repairs the relay of the sandbox
image must change code. The ticket
[fix(agent-runtime): a caller above the connection limit of the sandbox relay can lose the 503 answer](https://github.com/corekraft/kore/issues/9304)
is that ticket. It changes two files of the image folder and nothing else.

## Decision

### What the sandbox gets

- For that one ticket, the source also holds the files that lie directly below
  `apps/agent-runtime/image/` of `main`. Files in a folder below that folder are
  not given.
- Every other ticket gets the source of [`The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files`](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md): the folder `docs/` of `main`,
  and the title and the body of the ticket.
- The image files let the test of the relay run inside the sandbox from the
  source folder, with `python3 -B -m unittest discover -s apps/agent-runtime/image -p test_relay.py`.

### What may leave the sandbox

- For that one ticket, exactly two files may leave and change:
  `apps/agent-runtime/image/relay.py` and `apps/agent-runtime/image/test_relay.py`.
- The list is explicit. It is one fixed list in code, keyed by the ticket
  number. The service and the apply script hold the same list, and each checks a
  result against it.
- The service refuses every other path for that ticket. So no workflow, no hook, no flag,
  no environment, no policy, no package file, no lock file and no build file can
  leave. No new file, no deletion and no `docs/` file can leave with that ticket
  either.
- Every other ticket keeps the rule of [`The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files`](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md): only Markdown files below `docs/`
  may leave. Changed by [the amendment of 2026-12-27](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md#amendment-2026-12-27-many-tickets-in-one-sandbox-and-the-files-of-a-code-ticket).
- The checks of a result stay for these two files: the secret forms, the UTF-8
  text, the characters, the file mode and the size limits.

### Who reads the result

- A reader who did not give the ticket reads the result before anything is
  public. The reader reads the diff and names its digest.
- All pull request gates stay: the checks, the review and the merge rule of the
  repository. This record removes none of them.

### Later callers

- A later record may let a caller receive the checked files of a result through
  the API. This record builds none of that.

### Trust in the ticket

The service and the reader treat each ticket as trusted input. Give only a ticket of the owner or of a lane. The checks of a result find the secret forms that the service lists.

## Consequences

- A result for a ticket with a code way leaves the service only as a copy that a
  named operator makes, as [`The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files`](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md) says. It reaches `main` only after a reader
  has read its diff.
- The list in code is the only way for code to leave. Adding a file to it, or a
  ticket to it, is a change of this record. Changed by [the amendment of 2026-12-27](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md#amendment-2026-12-27-many-tickets-in-one-sandbox-and-the-files-of-a-code-ticket).

## What this form leaves out

- Code for any other ticket, and any other path: they come back with a later
  record, after a reader has checked what they change.
- Deletion and new files for a ticket with a code way.
- A route in the API that gives a checked file to a caller. See the refinement below.

## When to decide again

- Before a second ticket with a code way, or a change of its list, write a new
  record.

## Refinement 2026-12-27

The owner of the sandbox may fetch the checked result of this code way ticket by the API. The person needs the result, and no named operator reads files in the service pod for it, so the owner reads it directly through the route instead of waiting for a manual copy. This refinement replaces one earlier sentence: "A result for a ticket with a code way leaves the service only as a copy that a named operator makes". The next rule stays: the result reaches main only after a reader reads its diff.

The route is `GET /api/v1/agent-sandboxes/{id}/work/result`. It answers only the owner, the same way the start call checks the person. It answers exactly the stored bytes of the result, with the reader, the digest and the pull request unchanged. It gives no other text of the sandbox and answers with a fixed code when no checked result is ready.
