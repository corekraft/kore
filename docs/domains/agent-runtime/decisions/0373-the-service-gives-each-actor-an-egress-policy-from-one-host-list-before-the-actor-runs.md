---
status: accepted
summary: The service gives each agent sandbox an egress policy from one host list in git, and reads it back before each resume, each command and each terminal.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0373: The service gives each actor an egress policy from one host list before the actor runs

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 1](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike)

Refines:

- [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md).
  Condition 5 of that record permits GitHub and package sources. This record
  removes both from the destinations, because owner-main ruled so on
  2026-12-23. The risk section of that record names GitHub as a place that a
  credential can reach. The policy permits no connection from the sandbox to
  GitHub.

  This record also adds `downloads.claude.ai` to that condition. The installer
  runs in each sandbox and gets the program from that host. See
  [The image of an agent sandbox holds no Claude Code, and each sandbox gets the pinned release](0371-the-image-of-an-agent-sandbox-holds-no-claude-code-and-each-sandbox-gets-the-pinned-release.md).

## Context

An agent controls the code that runs in an agent sandbox. A person signs in to
Claude Code in it
([a person signs in to Claude Code from the terminal of an agent sandbox](https://github.com/corekraft/kore/issues/8474)).
So a sandbox must reach only the hosts that the sign-in, the model calls and the
install need.

## Decision

1. [`sandbox-egress-hosts.txt`](../../../../apps/agent-runtime/src/main/resources/sandbox-egress-hosts.txt)
   is the only source of the hosts. No API of the service takes a host.

   Exception: [A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox](0441-a-marked-agent-sandbox-can-have-a-worker-identity-with-one-grant-and-the-value-of-the-grant-stays-outside-the-sandbox.md).
2. GitHub and package sources are not on the list.
3. The service creates the egress policy of an actor after it creates the actor
   and before it resumes it.
4. Before each resume, each command and each terminal, the service reads the
   policy back and compares it with the list.

   Exception: [A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox](0441-a-marked-agent-sandbox-can-have-a-worker-identity-with-one-grant-and-the-value-of-the-grant-stays-outside-the-sandbox.md).
5. The service starts nothing when the policy is absent, empty or different.
6. The policy passes TLS to each host by its name, on port 443 only. The gateway
   does not decrypt it.

   Exception: [A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox](0441-a-marked-agent-sandbox-can-have-a-worker-identity-with-one-grant-and-the-value-of-the-grant-stays-outside-the-sandbox.md).
7. The service refuses a line of the list that is a wildcard, holds a port or is
   an address.
8. The service makes no policy for the golden actor.
9. After the read-back, the service runs the Claude Code installer of the image in
   the actor. The start returns only after the installer ends.
10. The service holds the whole installer command. No caller gives a part of it.
11. A start fails when the installer does not end with exit code 0. The service
    then deletes the actor that it created, and gives the reason of the
    installer.

## Consequences

- A new host needs a change in git and a new image of the service.
- The work in a sandbox gets no code from GitHub and installs no package.
- The install step has its own time limit. A change of one chart value changes
  it.
- A policy that a person changed stops the next resume, command and terminal of
  that sandbox.
- Each command and each terminal needs one more call to the Substrate API.
- The download host of the installer stays on the policy after the install.
- A check of a running sandbox compares its live policy with the list in git.
