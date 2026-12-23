---
status: accepted
summary: The service creates the egress policy of each agent sandbox from one host list in git, before the actor runs, and starts no actor whose policy differs.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0372: The service gives each actor an egress policy from one host list before the actor runs

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 1](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike)

## Context

An agent steers the code that runs in an agent sandbox, and a person signs in to Claude Code in it ([a person signs in to Claude Code from the terminal of an agent sandbox](https://github.com/corekraft/kore/issues/8474)). So a sandbox must reach only the hosts that the sign-in, the model calls and the install need.

## Decision

1. [`sandbox-egress-hosts.txt`](../../../../apps/agent-runtime/src/main/resources/sandbox-egress-hosts.txt) is the only source of the hosts. No API of the service takes a host.
2. The service creates the egress policy of an actor after it creates the actor and before it resumes it. It reads the policy back and compares it. A start or a resume with no policy, or with a different policy, fails.
3. The policy passes TLS to each host by its name, on port 443 only. The service refuses a line of the list that is a wildcard, holds a port or is an address.
4. The service makes no policy for the golden actor.

## Consequences

- A new host needs a change in git and a new image of the service.
- A policy that a person changed stops the next resume of that sandbox.
- The download host of the installer stays on the policy after the install.
- A check of a running sandbox compares its live policy with the list in git.
