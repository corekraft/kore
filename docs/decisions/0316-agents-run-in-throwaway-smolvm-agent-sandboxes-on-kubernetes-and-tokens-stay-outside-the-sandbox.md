---
status: accepted
scope: platform
summary: Each agent session runs in its own throwaway smolvm microVM on Kubernetes, built thin in Kore instead of adopting Agent Substrate, with its own hc for the owner's Herdr and no token inside it.
date: 2026-12-19
last-verified: 2026-12-19
---

# ADR 0316: Agents run in throwaway smolvm agent sandboxes on Kubernetes, and tokens stay outside the sandbox

Source: [Agent runtime charter](../domains/agent-runtime/CHARTER.md#what-it-offers)

Refines: [Containment comes from identities and a sandbox, not role guards](../domains/factory/decisions/0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md), [A session's token is made inside its launch wrapper from the identity store](../domains/factory/decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md) and [Grant decisions live in the Grants service and the record holds only the request and the policy](../domains/identity/decisions/0308-grant-decisions-live-in-the-grants-service-and-the-record-holds-only-the-request-and-the-policy.md)

- The microVM of an agent sandbox replaces the OS sandbox and the guards of the
  containment decision for a session that runs in an agent sandbox. The agent
  has full permissions inside, and its identity and grants still apply outside.
- No token enters the microVM. The token that the launch wrapper puts in the
  agent process stays outside the agent sandbox, and is added to each request
  on its way out.
- The grants of the `factory` suborg are one interim list until the Grants
  service is delivered. Identity owns and approves the list, as the Grants
  decision gives Identity the grants. The list ends when the Grants service
  is delivered.

## Context

Agent sessions run as hc terminals on kore-agent-runner. They share one kernel,
one filesystem and one network. Guards and an OS sandbox keep them apart, and
each guard is friction. A stray `pkill` once stopped two lanes
([Guard refuses pkill and killall, which stopped two lanes on kore-agents](https://github.com/corekraft/kore/issues/3795)).

The owner set the target in a grilling on 2026-12-19:

> agent runtime is the safe space to run agents. which means it's a locked-down place to run it, we grant what an agent access so that the agent can safely run their own work without worrying about leaks or anything. or even guards because it's running in a throwaway with all the nexessary permissions that it has.

> what I want is the agent-runtime can run my agents, however I can still connect to it much like I connect to agents right now on herdr-app so that I could still steer and have visibility

> agent-runtime is a first-class product that can be offered and not just a provisioned runtime.

The upstream project Agent Substrate runs agent sandboxes on Kubernetes with a warm
pool, and adds credentials outside the agent sandbox. It uses gVisor or Kata, and it
has no terminal path, so Herdr cannot show its agent sandboxes.

## Decision

The agent runtime is a domain with its own app, `apps/agent-runtime`.

| Question                  | Answer                                                                                                                                                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Build or adopt            | Build a thin agent runtime on smolvm. Borrow the warm pool and tokens outside the agent sandbox from Agent Substrate.                                                                                                    |
| Unit of isolation         | One agent sandbox for each session. It is never used again.                                                                                                                                                              |
| Owner of an agent sandbox | A suborg. The factory's lanes are the `factory` suborg. The holder is the session or person that uses the agent sandbox at the moment.                                                                                   |
| Steering                  | Each agent sandbox runs its own hc. A lead holds a grant to steer the writers it starts. No other agent sees an agent sandbox.                                                                                           |
| Owner visibility          | A sync on the owner's Mac adds each held agent sandbox as an hc machine and removes it when the agent sandbox ends. Only the owner's Mac gets this sync.                                                                 |
| How a lane asks           | Through the API: start, get, list and stop. `harness session spawn` calls the API.                                                                                                                                       |
| Views                     | None. The list of agent sandboxes is a feature. Undercurrent and the Lanes product read it.                                                                                                                              |
| Tokens                    | Each suborg brings its own model key in the secrets store. No token enters the microVM. A spike chooses how the token reaches the request.                                                                               |
| Grants in the slice       | One interim list for the `factory` suborg: Anthropic, git on `corekraft/kore`, and `gh`. Identity owns and approves it. It ends when the Grants service is delivered.                                                    |
| End of an agent sandbox   | Archive, then destroy. The warm pool starts a new one. A held agent sandbox ends after 2 hours idle or 24 hours alive, and its holder gets `blocked: agent sandbox expired; start a new one with harness session spawn`. |
| What survives             | What the agent pushed through its grants, its OpenTelemetry data in the telemetry stack, and its transcript in SeaweedFS. The ledger keeps a pointer.                                                                    |
| Sizes                     | Standard: 2 vCPU and 2 GiB. Live: 4 vCPU and 6 GiB, lower if the spike shows k3s runs in the agent sandbox with no Docker. Warm pool: 2. Factory quota: 8.                                                               |
| Other suborgs             | Quota 0 until all factory lanes use the agent runtime.                                                                                                                                                                   |

## Consequences

- The agent in an agent sandbox has full permissions and needs no guards inside it.
- A spike comes first. It finds how smolvm runs in a pod and how hc in the
  guest reaches Herdr. It also finds how a token reaches a request, and how much
  memory an agent sandbox uses.
- Each size, the warm pool and each quota is one number. A change applies to
  the next agent sandbox, so each number can go up or down without a stop.
- Agent sandboxes in kore-prod, and for suborgs other than `factory`, stay out
  of scope. Their capacity and capabilities do not exist yet.
