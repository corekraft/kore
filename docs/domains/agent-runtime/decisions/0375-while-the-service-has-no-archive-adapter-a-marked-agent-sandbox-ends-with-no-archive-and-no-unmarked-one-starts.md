---
status: accepted
summary: While the service has no archive adapter, each end of a marked agent sandbox reads the last results, signs out, deletes and tells the owner, and no agent sandbox with no mark starts.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0375: While the service has no archive adapter, a marked agent sandbox ends with no archive and no unmarked one starts

Source: [`docs/domains/agent-runtime/CHARTER.md` § Invariants](../CHARTER.md#invariants)

Refines:

- [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
- [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)
- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)

## Context

No archive adapter exists. So a stop signed a marked agent sandbox out, but the
delete waited for the 7 day limit. An agent sandbox with no mark never ended.
Owner-main decided this on 2026-12-23, on
[`feat(agent-runtime): a person signs in to Claude Code from the terminal of an agent sandbox, and a list shows each sandbox that waits for it`](https://github.com/corekraft/kore/issues/8474).

## Decision

A service with no archive adapter is in its own state. This state is not a failed
archive.

In this state, each end of a marked agent sandbox does the same steps. An end is
a stop by the owner, 24 hours with no work, 24 hours with no first sign-in, or
the 7 day limit.

1. The service reads the finished results one last time. The service has no
   results reader yet. So it reads nothing, and the notice says so.
2. It runs the sign-out.
3. It deletes the agent sandbox with its disk.
4. It tells the owner why it deleted the agent sandbox, and that no archive
   exists.

No step stops the delete. If the last read or the sign-out fails, the notice says
so. The service sends nothing to an agent sandbox that Substrate reports as
suspended or crashed.

A start with `signIn` true asks for no worker identity. Exception: [A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox](0441-a-marked-agent-sandbox-can-have-a-worker-identity-with-one-grant-and-the-value-of-the-grant-stays-outside-the-sandbox.md). The next rule is for a
marked agent sandbox that holds one.

A revoke of the worker identity that fails does not stop the delete. The service
keeps the open revoke through a restart. It tries it at each sweep, until it
succeeds or the identity ends by itself. See
[A worker identity is a grants record that ends with its sandbox](../../identity/decisions/0333-a-worker-identity-is-a-grants-record-that-ends-with-its-sandbox.md).
The owner gets a notice with that end. A second notice tells the owner the
result.

This holds at each end of a marked agent sandbox, also a crashed, a suspended
and a lost one.

In this state, no agent sandbox with no mark starts. The service makes nothing
for such a start, and the warm pool starts none. The service says that it has no
archive adapter. It says this at its start, in the list of agent sandboxes and in
the answer to a marked start.

When the service has an adapter and its archive fails, nothing changes. The rule Archive
first and the sign-out rule of the sign-in record stay.

## Consequences

- Kore keeps no transcript of a marked agent sandbox in this state. The service
  has no results reader yet. So it copies no result of that sandbox to the
  private holding repository.
- An agent sandbox with no mark waits for the archive adapter.
- An agent sandbox cannot give a runtime proof by an archive link until the
  adapter exists. See
  [`A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison`](../../../decisions/0319-a-runtime-proof-from-an-agent-sandbox-proves-each-change-and-each-activation-stage-and-a-stage-advances-on-it-with-no-wait-and-no-comparison.md).
