---
status: active
summary: The agent runtime runs each agent session in its own throwaway microVM, an agent sandbox, on Kubernetes. The sandbox gets only what its grants allow, holds no token, and shows in the owner's Herdr. It is a first-class product for tenants, and the factory's lanes use it as the factory suborg.
last-verified: 2026-12-19
owns: ["docs/domains/agent-runtime/**", "apps/agent-runtime/**"]
---

# Agent runtime

Kore is the safe place to run ideas and agents and have them deliver. The
agent runtime is the domain that runs the agents. Each agent session runs in
its own agent sandbox: a throwaway microVM with full permissions inside and
only its grants outside. The agent needs no guards, because no token is in the
sandbox and nothing on its disk outlives it.

The decision is
[Agents run in throwaway smolvm agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../decisions/0316-agents-run-in-throwaway-smolvm-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md).
Where the sandboxes run is
[kore-agent-runner becomes the tainted agent sandbox node of kore-nonprod](../host-node/decisions/0317-kore-agent-runner-becomes-the-tainted-agent-sandbox-node-of-kore-nonprod.md).

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **An agent sandbox for each session.** The API starts, gets, lists and stops
  agent sandboxes. `harness session spawn` calls it, so a lane changes nothing.
- **A warm pool.** Agent sandboxes start before a session asks, so a session
  gets one at once.
- **The list of agent sandboxes.** Each entry has its suborg, its lane, product
  and idea labels, its holder, its state (warm, held, archiving or gone), its
  size, its start time, and links to its telemetry and its transcript.
- **Steering through Herdr.** Each agent sandbox runs its own hc. The owner's
  Mac adds each held sandbox as an hc machine, and a holder steers the
  sandboxes its grants name.
- **An archive at the end.** The transcript goes to SeaweedFS and the
  OpenTelemetry data goes to the telemetry stack before the sandbox ends.

## What it does not offer

- **A view.** Undercurrent gives the overall view, and the Lanes product gives
  the lanes view. Both read the list.
- **A token in the sandbox.** Tokens come from the secrets store and are added
  outside the microVM.
- **A sandbox that lives on.** A sandbox is never used twice. A held sandbox
  ends after 2 hours idle or 24 hours alive.
- **Its own access model.** A sandbox is a caller, and its access is the set of
  grants it holds, as the [App model](../app-model.md) defines.

## Next to other domains

- **Factory** spawns sessions through the API and moves its lanes into agent
  sandboxes one at a time.
- **Host and node** runs kore-agent-runner as the agent sandbox node of
  kore-nonprod.
- **Identity** keeps the grants. Until the Grants service is delivered, the
  grants are a fixed, reviewed list in this domain's configuration.
- **Secrets** keeps each suborg's model key and tokens.
- **Telemetry** keeps the OpenTelemetry data: cost, tool calls and sessions.
- **Data protection** keeps the transcripts in SeaweedFS.
- **Images** builds and signs the sandbox image.
- **Undercurrent** and **Lanes** read the list of agent sandboxes.

## Invariants

- **One session, one sandbox.** No sandbox runs two sessions or runs again.
- **No token enters a sandbox.**
- **Archive first.** A sandbox ends only after its archive is confirmed.
- **No sandbox sees another** unless a grant names it.
- **No downtime.** A change to the agent runtime or its node stops no running
  lane.
