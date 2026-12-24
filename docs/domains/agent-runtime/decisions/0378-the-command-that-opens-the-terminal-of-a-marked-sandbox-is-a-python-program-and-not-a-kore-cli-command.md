---
status: accepted
summary: The command that opens the terminal of a marked agent sandbox is a Python program in tools/agent-terminal, with the standard library only, and not a command of the Kore CLI.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0378: The command for the terminal of a marked agent sandbox is a Python program, not a Kore CLI command

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

## Context

The owner signs in to Claude Code in the terminal of a marked agent sandbox. See
[The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md).
A program on the Mac of the owner must sign the owner in and
show that terminal. The ticket is
[feat(agent-runtime): a command on the Mac signs the person in and opens the terminal of a sandbox](https://github.com/corekraft/kore/issues/8564).

On 2026-12-23 the writer of the change proposed this: Python 3 with the standard
library only, the reuse of
[`ws.py`](../../../../apps/agent-runtime/image/ws.py), and the directory
`tools/agent-terminal/`. The lead session of agent-runtime accepted the proposal
on the same day. Nobody compared it with the Kore CLI then.

The writer of this record checked two facts after that choice, on 2026-12-23:

- `kore login` signs a person in with the device authorization grant. The record
  [The Kore CLI logs a person in with the device authorization grant and a public client](../../cli/decisions/0325-the-kore-cli-logs-a-person-in-with-the-device-authorization-grant-and-a-public-client.md)
  gives that grant to the client `kore-cli`.
- The Kore CLI has no websocket client.

## Decision

The command is a Python program in `tools/agent-terminal/`. It is not a command
of the Kore CLI.

The reasons are these two:

- The program uses the Python standard library only, so the owner installs no
  Python package. It runs on Python 3.13.5, which `mise exec python@3.13.5`
  gives.
- The program reuses `ws.py`, the frame code of the relay in the agent image. So
  the two ends of the terminal share one frame code.

## Consequences

- A change of `ws.py` changes the two ends. The tests of the command run with the
  tests of Agent runtime.
- The command has its own code for the device authorization grant. So two
  programs of Kore do that grant.
- Move the command into the Kore CLI when one of these is true. Then a new record
  replaces this one.
  - The Kore CLI gets a websocket client for a different command.
  - A second person must run the command, or a person must run it with no
    checkout of this repository.
  - A change to the sign-in of a person needs an edit in the two programs.
