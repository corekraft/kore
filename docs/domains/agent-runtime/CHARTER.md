---
status: active
summary: The agent runtime runs each agent session in its own throwaway microVM, an agent sandbox, on Kubernetes. The sandbox gets only what its grants allow, holds no token except under one recorded exception for the Claude sign-in of the owner, and shows in the owner's Herdr. It is a first-class product for tenants, and the factory's lanes use it as the factory suborg.
last-verified: 2026-12-19
owns: ["docs/domains/agent-runtime/**", "apps/agent-runtime/**", "tools/agent-terminal/**", "tools/kore/src/config/agent-runtime-managed-settings.spec.ts"]
---

# Agent runtime

Kore is the safe place to run ideas and agents and have them deliver. The
agent runtime is the domain that runs the agents. Each agent session runs in
its own agent sandbox: a throwaway microVM with full permissions inside and
only its grants outside. The agent needs no guards, because no token is in the
agent sandbox and nothing on its disk outlives it. There is one recorded
exception, with its own conditions and limits. See
[The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](decisions/0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md).

The decision is
[Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md).
The record [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](decisions/0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md) replaces the runtime of that decision: Agent Substrate runs the agent sandboxes. No plan or record on main decides the node that the workers run on yet.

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
  Mac adds each held agent sandbox as an hc machine, and a holder steers the
  agent sandboxes its grants name. A marked agent sandbox is the exception: no
  agent client steers it. It gets its work by ticket number only. See
  [agent-runtime does all of GitHub for a marked agent sandbox, and a result reaches kore only after a reader accepts it](decisions/0360-agent-runtime-does-all-of-github-for-a-marked-agent-sandbox-and-a-result-reaches-kore-only-after-a-reader-accepts-it.md).
- **An archive at the end.** The transcript goes to SeaweedFS and the
  OpenTelemetry data goes to the telemetry stack before the agent sandbox ends.
  Until 2027-02-26, on kore-nonprod only and for kore-local (the standing environment and a throwaway proof run) with made-up data only, the transcript of an agent sandbox with no mark goes to the service's own retained volume instead. See [For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26](decisions/0416-for-a-limited-time-agent-runtime-keeps-the-command-transcript-of-an-agent-sandbox-with-no-mark-on-its-own-volume-on-kore-nonprod-only-until-2027-02-26.md).
  Until 2027-02-26, on kore-nonprod only and for kore-local (the standing environment and a throwaway proof run) with made-up data only, the OpenTelemetry data of an agent sandbox with no mark does not go to the telemetry stack. See [For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26](decisions/0416-for-a-limited-time-agent-runtime-keeps-the-command-transcript-of-an-agent-sandbox-with-no-mark-on-its-own-volume-on-kore-nonprod-only-until-2027-02-26.md).

## What it does not offer

- **A view.** Undercurrent gives the overall view, and the Lanes product gives
  the lanes view. Both read the list.
- **A token in the agent sandbox.** Tokens come from the secrets store and are added
  outside the microVM. The one exception is the sign-in that the record above
  permits.
- **An agent sandbox that lives on.** An agent sandbox without the mark for sign-in is never used twice. A held
  agent sandbox ends after 2 hours idle or 24 hours alive. A marked agent sandbox takes
  many tickets of one lane. It has its own end rules, which the record above
  gives.
- **Its own access model.** An agent sandbox is a caller, and its access is the set of
  grants it holds, as the [App model](../app-model.md) defines.

## Next to other domains

- **Factory** spawns sessions through the API and moves its lanes into agent
  sandboxes one at a time.
- **Host and node** keeps kore-agent-runner, the VM that this domain leases
  capacity on. It is separate from kore-nonprod and does not join it as a node.
  How the lease works is still open. See
  [kore-agent-runner stays separate from kore-nonprod, and agent-runtime leases its agent sandboxes from it](../host-node/decisions/0433-kore-agent-runner-stays-separate-from-kore-nonprod-and-agent-runtime-leases-its-agent-sandboxes-from-it.md).
- **Identity** owns the grants. Until the Grants service is delivered, the
  grants of the `factory` suborg are one interim list. Identity approves that
  list, and this domain reads it.
- **Secrets** keeps each suborg's model key and tokens.
- **Telemetry** keeps the OpenTelemetry data: cost, tool calls and sessions.
- **Data protection** keeps the transcripts in SeaweedFS.
  Until 2027-02-26, on kore-nonprod only and for kore-local (the standing environment and a throwaway proof run) with made-up data only, the transcripts of an unmarked agent sandbox stay on the service's own volume instead. See [For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26](decisions/0416-for-a-limited-time-agent-runtime-keeps-the-command-transcript-of-an-agent-sandbox-with-no-mark-on-its-own-volume-on-kore-nonprod-only-until-2027-02-26.md).
- **Images** builds and signs the agent sandbox image.
- **Undercurrent** and **Lanes** read the list of agent sandboxes.

## Invariants

- **One session, one agent sandbox.** No agent sandbox runs two sessions or runs
  again. The one exception is a marked agent sandbox.
- **No token enters an agent sandbox.** The one exception has its own record. See
  [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](decisions/0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md).
- **Archive first.** An agent sandbox ends only after its archive is confirmed.
  Until 2027-02-26, on kore-nonprod only and for kore-local (the standing environment and a throwaway proof run) with made-up data only, the file store on the retained volume is the archive adapter for this interim. For an unmarked agent sandbox the transcript alone confirms the archive, with no telemetry confirmation. See [For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26](decisions/0416-for-a-limited-time-agent-runtime-keeps-the-command-transcript-of-an-agent-sandbox-with-no-mark-on-its-own-volume-on-kore-nonprod-only-until-2027-02-26.md).
  An agent sandbox with no mark has no other exception. None starts while the service
  has no archive adapter. A marked agent sandbox has these exceptions:
  - The service has no archive adapter. Each end reads the last results, signs
    out, deletes and tells the owner. See
    [While the service has no archive adapter, a marked agent sandbox ends with no archive and no unmarked one starts](decisions/0375-while-the-service-has-no-archive-adapter-a-marked-agent-sandbox-ends-with-no-archive-and-no-unmarked-one-starts.md).
  - At its 7 day limit, as the record above gives.
  - Substrate suspends it or has suspended it. The service deletes it at its next
    sweep, at most 60 seconds later, with no archive, because the copy of its
    memory must go.

  A marked agent sandbox that crashed, or that lost its actor, has no files left
  to archive. The service ends it at the next sweep.
- **No agent sandbox sees another** unless a grant names it. One exception: each
  caller of a suborg reads the owner notices of that suborg, which name its
  marked agent sandboxes. See
  [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](decisions/0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
- **No downtime.** A change to the agent runtime or its node stops no running
  lane.
