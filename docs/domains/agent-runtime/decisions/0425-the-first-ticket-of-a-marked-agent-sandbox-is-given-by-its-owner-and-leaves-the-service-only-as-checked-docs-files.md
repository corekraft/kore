---
status: proposed
summary: For the first ticket of a marked agent sandbox, its owner gives the work with their own sign-in, the service gives only docs/ and the ticket text, and only checked Markdown files below docs/ leave the service, copied by a named operator.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0425: The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime does all of GitHub for a marked agent sandbox, and a result reaches kore only after a reader accepts it](0360-agent-runtime-does-all-of-github-for-a-marked-agent-sandbox-and-a-result-reaches-kore-only-after-a-reader-accepts-it.md).
  It refines that record for the first ticket only. Each later ticket keeps the design of that record until a later record decides it.

## Context

A marked agent sandbox holds the sign-in of its owner, as
[The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)
says. The sandbox reaches no host of GitHub, as
[The service gives each actor an egress policy from one host list before the actor runs](0373-the-service-gives-each-actor-an-egress-policy-from-one-host-list-before-the-actor-runs.md)
says.

The first ticket needs one sandbox and one result. The holding repository and the
GitHub App of the earlier record are more than that ticket needs. This record
gives the first ticket a smaller form and keeps the earlier design for later
tickets.

## Decision

### Who gives the work

- The person who owns the marked sandbox gives the work, with their own sign-in.
- No agent client can give the work.
- The service reads the login of the owner from the file `owner-login` of the
  ConfigMap `agent-runtime-person`, when it starts. The flag
  `agent-runtime.ticket-work` needs this file. With the file empty, the service
  refuses each ticket of a person with `WORK_OWNER` and starts no work.
- A start that the relay refuses answers `WORK_REFUSED` with 409, and nothing
  runs. Claude Code waits at an empty input line in `~/work`, or the source of
  the ticket is corrected, then the same call starts the same ticket again. A
  start that the relay answers with an error is read before it is refused.
- A ticket whose start the relay answered as not started is read before any new
  start. The read starts the same ticket again only when it answers `notStarted`
  or no work (404). Each other state settles the record of the first start, with
  its base and its source paths, and no source is read again.
- The one call that gives the work is the call of
  [feat(agent-runtime): a marked agent sandbox gets its work by ticket number only](https://github.com/corekraft/kore/issues/8519).

### What the sandbox gets

- The service gives the sandbox only the folder `docs/` of `main`, and the title
  and the body of the ticket.

### What may leave the sandbox

- Only files with the suffix `.md` below `docs/` may leave.
- A file below `docs/agents/` may not leave.
- No file named `AGENTS.md` or `CLAUDE.md` may leave, in any folder.

### The result

- The service stores only a result that passed its check.
- There is no holding repository and no GitHub App. No API answer holds text of
  the sandbox.
- A named operator copies the result file from the volume of the service.
- A script writes the files on the named base commit.
- A reader who did not write the files reads the diff and names its digest.

### When to decide again

- Before a second sandbox, or a ticket that changes more than these files, this
  decision is made again.

## Consequences

- The holding repository and the GitHub App of the earlier record are not built
  for the first ticket.
- A result leaves the service only as a copy that a named operator makes. It
  reaches `main` only after a reader has read its diff.
- The service still reads the ticket and the folder `docs/` of `main` from
  GitHub. So the service still needs a route to GitHub. This record does not
  decide how that route is given. While the flag `agent-runtime.ticket-work` is
  on, the service pod reaches one address range of GitHub on TCP 443, with no
  token.

## What this form leaves out

- No holding repository and no GitHub App: they come back before a result must
  leave the service without a copy by a person.
- No key exception and no new token, which
  [feat(agent-runtime): the runner holds the client secret under one recorded exception and hands out only short access tokens, off by default](https://github.com/corekraft/kore/pull/8514)
  would add: they come back before an agent client gives work.
- Only `docs/` as source: the whole tree comes back before a ticket must read or
  change other files.
- No comments of the ticket: they come back with a rule that says whose comments
  a sandbox can read.
- One ticket for each sandbox: a second ticket comes back when a new sign-in for
  each ticket costs the person too much time.
- No result that the service takes by itself and no notice of a wait: they come
  back before a ticket runs without the person.
- No refusal of a ticket of another product: it comes back before a second product
  or an agent client gives work.
- The filter of stored records is not complete
  ([feat(agent-runtime): a filter keeps a Claude credential out of the records of a marked agent sandbox](https://github.com/corekraft/kore/issues/8500)):
  it comes back before the service stores text of a sandbox.

## Refinement 2026-12-27

The owner of the sandbox may fetch the checked result by the API. The person needs the result, and no named operator reads files in the service pod for it, so the owner reads it directly through the route instead of waiting for a manual copy. This refinement replaces the earlier sentences "No API answer holds text of the sandbox" and "A result leaves the service only as a copy that a named operator makes".

The route is `GET /api/v1/agent-sandboxes/{id}/work/result`. It answers only the owner, the same way the start call checks the person. It answers exactly the stored bytes of the result, with the reader, the digest and the pull request unchanged. It gives no other text of the sandbox and answers with a fixed code when no checked result is ready.
