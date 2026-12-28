---
status: proposed
summary: For the first ticket of a marked agent sandbox, and for the three text tickets that When to decide again names, its owner gives the work with their own sign-in (as a bridge, an agent session can use that sign-in), the service gives only docs/ and the ticket text, and only checked Markdown files below docs/ leave the service, copied by a named operator. Changed by the amendment of 2026-12-27 at the end of this record.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0425: The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime does all of GitHub for a marked agent sandbox, and a result reaches kore only after a reader accepts it](0360-agent-runtime-does-all-of-github-for-a-marked-agent-sandbox-and-a-result-reaches-kore-only-after-a-reader-accepts-it.md).
  It refines that record for the first ticket and for the three text tickets that When to decide again names. Each later ticket keeps the design of that record until a later record decides it.
- [Agents have their own identity for each role and act for a person only by token exchange](../../identity/decisions/0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md)

## Context

A marked agent sandbox holds the sign-in of its owner, as
[The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)
says. The sandbox reaches no host of GitHub, as
[The service gives each actor an egress policy from one host list before the actor runs](0373-the-service-gives-each-actor-an-egress-policy-from-one-host-list-before-the-actor-runs.md)
says.

The first ticket needs one sandbox and one result. The holding repository and the
GitHub App of the earlier record are more than that ticket needs. This record
gives the first ticket a smaller form and keeps the earlier design for later
tickets. On 2026-12-27 the owner said yes to three more text tickets after [the one test of a move on a scratch cluster](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md#one-test-of-a-move-on-a-scratch-cluster), one sign-in each, so this form holds for them too.

## Decision

### Who gives the work

- The person who owns the marked sandbox gives the work, with their own sign-in.
  [The bridge](#a-bridge-a-helper-session-confirms-a-sign-in) is the one exception to this.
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

#### A bridge: a helper session confirms a sign-in

As a bridge, a helper session on the computer of the owner may confirm a sign-in of kore-terminal. It needs a yes of the owner to that one sign-in. The owner gave the yes to this bridge on 2026-12-27, through a session on the Mac. The bridge ends in an environment when the Lanes client gives the work there.

The service still refuses an agent client. With the bridge, an agent session holds the token of the person and gives the work with it.

This bridge is an exception that ends. It departs from the rule [An agent is a first-class user](../../../principles/platform-agents/an-agent-is-a-first-class-user.md): the agent does not act with its own identity. It also refines [Agents have their own identity for each role and act for a person only by token exchange](../../identity/decisions/0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md): the agent session carries the person without token exchange. [An agent client with the audience agent-runtime has standard token exchange off](../../identity/decisions/0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md) stays as it is: no agent client gets the exchange or acts for a person. The session uses kore-terminal. The reason: the service refuses an agent client, an agent client with this audience has no token exchange, and the Lanes client does not give the work yet.

Conditions of the bridge:

- The calling session shows its code and the client name first.
- The helper opens only the device page of the platform realm of that environment. It opens no other page.
- The helper shows the owner the code and the client name that the page shows. Then the owner says yes or no.
- The code on the page is equal to the code of the calling session.
- The helper confirms no other client than kore-terminal.
- The helper types no password and no code of a second factor. If a page asks for one, the helper stops.
- The calling session gets the token of the person. It writes the token into no file, log or message.
- The calling session uses the sign-in for that one call. Then it ends the sign-in and keeps no refresh token.
- The calling session records the time and the ticket of each such sign-in, without the code.

The rules above are rules for the two sessions, not a technical limit. To the service, the token looks like the token of the person.

A confirmation by the helper is not the same proof as a confirmation by the person. The bridge does not count as proof for [the real sign-in proof](https://github.com/corekraft/kore/issues/8563), and no person gives a consent to a service through it.

### What the sandbox gets

- The service gives the sandbox only the folder `docs/` of `main`, and the title
  and the body of the ticket. Changed by [the amendment of 2026-12-27](#amendment-2026-12-27-many-tickets-in-one-sandbox-and-the-files-of-a-code-ticket).

### What may leave the sandbox

- Only files with the suffix `.md` below `docs/` may leave. Changed by [the amendment of 2026-12-27](#amendment-2026-12-27-many-tickets-in-one-sandbox-and-the-files-of-a-code-ticket).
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
- A new sandbox after the one before has ended is not a second sandbox. The form of this record also holds for the text tickets:
  - [docs(agent-runtime): add the capability proof-check to the capabilities file of the agent runtime](https://github.com/corekraft/kore/issues/7597)
  - [docs(images): state the rule of the local image lock so it matches the entry reference](https://github.com/corekraft/kore/issues/7992)
  - [Decide how an environment refuses kore platform up from an older version or a second machine](https://github.com/corekraft/kore/issues/5831)

  One sandbox for each, one after the other.
  The sign-in exception record says when a sandbox has ended. See [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md).

## Consequences

- The holding repository and the GitHub App of the earlier record are not built
  for the first ticket. The same holds for the three text tickets that When to decide again names.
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
  change other files. Changed by [the amendment of 2026-12-27](#amendment-2026-12-27-many-tickets-in-one-sandbox-and-the-files-of-a-code-ticket).
- No comments of the ticket: they come back with a rule that says whose comments
  a sandbox can read.
- One ticket for each sandbox: a second ticket comes back when a new sign-in for
  each ticket costs the person too much time. Changed by [the amendment of 2026-12-27](#amendment-2026-12-27-many-tickets-in-one-sandbox-and-the-files-of-a-code-ticket).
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

## Amendment 2026-12-27: many tickets in one sandbox, and the files of a code ticket

Decided by: owner, 2026-12-27.

It holds only while its flags are on. Both flags are off.

### Why

A new sign-in for each ticket now costs the person too much time.
Most tickets of a product change code, so a code ticket must be able to bring code out of the sandbox.

### What this amendment replaces

In this record:

- "Each later ticket keeps the design of that record until a later record decides it." This amendment decides for further tickets and for code tickets. They keep the smaller form of this record, with no holding repository and no GitHub App.
- The line "One ticket for each sandbox".
- The line "Only `docs/` as source", for a ticket with a section "Files".
- "Only files with the suffix `.md` below `docs/` may leave", for a ticket with a section "Files".

In [One ticket of a marked agent sandbox may bring out two image files of the relay, and no other code](0428-one-ticket-of-a-marked-agent-sandbox-may-bring-out-two-image-files-of-the-relay-and-no-other-code.md), for a ticket with a section "Files":

- Every other ticket gets only `docs/`, the title and the body. Such a ticket also gets its named files.
- Every other ticket keeps the rule that only Markdown files below `docs/` may leave.
- "The list in code is the only way for code to leave."
- "Before a second ticket with a code way, or a change of its list, write a new record." This amendment is that record.

The sentences that change for an agent client are named in [Lanes gives tickets under a consent of the signed-in person](https://github.com/corekraft/kore/pull/9501).

### Many tickets on one sign-in

- One marked agent sandbox takes further tickets of one product, for 7 days at most.
- It takes one ticket at a time.
- The next ticket starts only after one of two takes the checked result of the ticket before, or after the person closes that ticket, as the sentence on closing below says.
- The two are the person, and the Lanes client under [Lanes gives tickets under a consent of the signed-in person](https://github.com/corekraft/kore/pull/9501).
- After 7 days the service deletes the sandbox. A result that nobody took is lost. Then the owner signs in to a new one.
- Each new ticket starts from a clean work folder.
- One sign-in of the owner covers these tickets. The sign-in stays in the sandbox the whole time.
- Each agent in the sandbox can read that sign-in.
- A red run of the pull request goes back to the same sandbox, for the same ticket. This is not built yet.
- The person closes an unstarted, failed, refused or waiting ticket with one call, so the sandbox takes the next ticket. A ticket whose result holds a secret cannot be closed, and its sandbox takes no further ticket.
- The flag `agent-runtime.ticket-work-repeat` guards the further tickets.

### What a code ticket may change

The owner decided that a code ticket may change the repository, with five exceptions.
The five are guards, workflows, rights, passwords and keys, and files of the live site.
A fixed rule in the service refuses these five, also when a ticket names them.

The first stage is narrower than that. A file leaves only when the section "Files" of the ticket names it.
It must also have one of these forms:

- a source folder of an app
- `tools/kore/src/` or `tools/kore/integration/`
- a Markdown file below `docs/`, but no decision, no idea and no agent document
- one of the two relay files of the sandbox image

In these forms, the service also refuses:

- `apps/grants/` and `apps/credential-provider/`
- each resources folder and each migration folder
- the security, ticket-result and contract folders of the command line tool
- its own source
- each path where a folder name or a file name shows guards, rights, passwords or sign-in

The service tests each changed path. When it refuses one path, no part of the result leaves.

The answer names the refused path only when the path is printable ASCII, is short, and holds no secret form.
That name is the one text of the sandbox that an answer can hold apart from the checked result.

A section Files applies before the two-file list of [One ticket of a marked agent sandbox may bring out two image files of the relay, and no other code](0428-one-ticket-of-a-marked-agent-sandbox-may-bring-out-two-image-files-of-the-relay-and-no-other-code.md). A ticket with no section Files keeps the rules of that record and of the documents.

The sandbox also gets the named files as source.
The flag `agent-runtime.ticket-work-paths` guards these rules. With the flag off, the rules above for documents hold.
A later record widens the forms.

### What stays

- A reader who did not write the files reads each change before it is public. This reader can be an agent session.
- The service takes no result to GitHub by itself.
- A new decision is necessary before a second sandbox at the same time.
- A new decision is also necessary before a second product, and before the service writes to GitHub.

