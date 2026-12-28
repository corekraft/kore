---
status: accepted
summary: One named person, read from files outside git, reads a marked agent sandbox by its id and opens its terminal, has no other right, and loses an open terminal after one hour.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0403: One named person opens the terminal of a marked agent sandbox

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [The caller of the agent-runtime API is the client of a platform token](0356-the-caller-of-the-agent-runtime-api-is-the-client-of-a-platform-token.md)
- [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)
- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md):
  this record changes its rule for the terminal.

## Context

The owner signs in to Claude Code through the terminal of a marked agent
sandbox. No agent client gets that terminal. The owner decided on 2026-12-23 to
sign in to each agent sandbox in person. That decision came relayed by a session
on the Mac of the owner. The right is for one named person only.
[Owner-main ruled this right on 2026-12-24](https://github.com/corekraft/kore/issues/8478#issuecomment-8030649550).

These two tickets hold the decision:

- [feat(agent-runtime): a person signs in to Claude Code from the terminal of an agent sandbox, and a list shows each sandbox that waits for it](https://github.com/corekraft/kore/issues/8474)
- [feat(agent-runtime): the owner opens a terminal in an agent sandbox that waits for a sign-in](https://github.com/corekraft/kore/issues/8478)

## Decision

### Who

- One person. The service reads this person at its start from files outside git.
  No record, log line or answer names the person.
- The token comes from a public client of the realm `platform`. The setting
  `agent-runtime.person.client-id` names that client.
- The token holds no claim `kore_suborg`. The service refuses one that holds it.
- The service matches the claim `sub` with the subject of the person.
- The flag `agent-runtime.caller-tokens` must be on for that client.

### What

- The person reads a marked agent sandbox by its id.
- The person opens the terminal of a marked agent sandbox.
- The person has no other right. Each other call refuses the token.
- Each agent sandbox has one terminal of the person at a time.
- The service keeps one of its terminal sessions for the person. An agent client
  cannot take that session.

### What ends it

- The sweep closes a terminal of the person that is one hour old.
- The end of the agent sandbox closes the terminal.
- The sweep closes the terminal when the flag is off for the client. A flag that
  the service cannot read counts as off. The flag client can keep its last answer
  for 15 minutes.
- A restart of the service closes each terminal. After a restart with no person
  set, no token counts as a person.

### What the service logs

- An audit line for each call of the person that it admits, with the method and
  the path.
- An audit line for each refusal of a call of the person, with its cause.
  A token that is not valid, or that the service cannot check, counts as nobody, so its refusal writes no such line.
- An audit line for each opening and each close of a terminal. With the audit log
  off, no terminal opens.

No line holds the content of a terminal or the name of the person.

### What the right does not cover

The right puts no limit on a cluster administrator or on root on the node. Each
of them still reaches each agent sandbox. See
[Who can read it](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md#who-can-read-it).

## Consequences

- The caller rule for agent clients stays. The person is the one caller that has
  no suborg.
- No real person can use the right before the public client `kore-terminal` is on.
  The flag is off in local. In kore-nonprod the flag is on: [Turn the two agent runtime Keycloak clients on in kore-nonprod](https://github.com/corekraft/kore/issues/9170) turned it on, by [the answer of owner-main there](https://github.com/corekraft/kore/issues/9170#issuecomment-8068801271).
  The client is declared in [The kore-terminal client is a separate public client that gives a person a token for agent-runtime](../../identity/decisions/0386-the-kore-terminal-client-is-a-separate-public-client-that-gives-a-person-a-token-for-agent-runtime.md).
  To turn it on in another environment is a separate request to owner-main.

## Refinement 2026-12-27

[Lanes gives tickets under a consent of the signed-in person](../../identity/decisions/0437-lanes-gives-tickets-under-a-consent-of-the-signed-in-person.md) gives the named person one more right: a call that only stops a consent.
