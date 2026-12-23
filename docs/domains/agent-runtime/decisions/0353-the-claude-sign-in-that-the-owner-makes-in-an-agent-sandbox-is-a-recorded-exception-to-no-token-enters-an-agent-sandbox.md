---
status: accepted
summary: The Claude sign-in that the owner makes personally, through the terminal, in the unmodified Claude Code is the one credential that can exist inside one agent sandbox of kore-nonprod, after seven conditions and three output limits are in place.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0353: The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox

Owner-main ruled for this exception on 2026-12-23. The request is
[docs(agent-runtime): record the one exception for the sign-in of the owner inside an agent sandbox](https://github.com/corekraft/kore/issues/8477).

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
- [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md)

## Context

Two records say that no token enters an agent sandbox:
[Agents run in throwaway Kata Containers agent sandboxes](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
and
[agent-runtime adopts Agent Substrate](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
The owner signs in to Claude Code in person, inside an agent sandbox.
This puts one credential inside that sandbox. The sign-in is also a secret
outside the secrets store, and the principle permits that only with a recorded
exception.

## Decision

Permit one exception to the rule that no token enters an agent sandbox.

### The credential

- The exception covers one credential only: the Claude sign-in that the owner
  makes personally, through the terminal, in the unmodified Claude Code.
- It does not cover a GitHub token or any other credential. For each of these,
  no token enters an agent sandbox.
- Kore does not collect, store, copy or inject the sign-in. The risk section
  says where the agent can still put it.
- The sign-in is in the one agent sandbox where the owner made it.
- Kore does not rotate the sign-in. No document says that the sign-out of
  Claude Code revokes a claude.ai sign-in. So a copied credential counts as
  valid after the sign-out. The owner ends the session in the account settings.

### Who can read it

These can read it:

- the agent in that sandbox
- the holder of its command and terminal routes
- root on the node
- a cluster administrator
- each identity that can open the shell, or can get one that can.

### Conditions before the first real sign-in

1. This record reaches `main`, and [AGENTS.md](../../../../AGENTS.md) lists
   it. It refines
   [Agents run in throwaway Kata Containers agent sandboxes](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
   and
   [agent-runtime adopts Agent Substrate](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
   It says who can read the credential. Owner-main approves its exact head.
2. Suspend stays off for a marked agent sandbox, which is an agent sandbox with
   the mark for sign-in. The start of the sandbox sets the mark. The service
   refuses the suspend call. The service makes no golden snapshot from such a
   sandbox. A test shows each refusal.
3. The relay hardening reaches `main`
   ([`fix(agent-runtime): harden the terminal relay before the image is published or runs outside the trial`](https://github.com/corekraft/kore/issues/8424)).
   A recorded proof shows that no other actor and no other pod reaches the
   relay.
4. No terminal recording, transcript, log or telemetry holds terminal input or
   output during the sign-in. A test with a made-up marker text looks in each
   of these places.
5. Egress is default-deny. The sandbox reaches only these destinations:

   - the hosts of the sign-in and the model
   - GitHub
   - the package sources that the work needs.

   The list is in git. A recorded run shows that a connection to a destination
   outside the list fails.

6. Kore puts the credential into no copy, no shared volume and no backup. At
   each end, the sandbox runs the sign-out of Claude Code. Then the service
   deletes the sandbox with its disk. At each end, the service also tells the
   owner to end that session in the account settings. Before the first sign-in,
   the owner checks that they can find that place.
7. A proof with no real account covers the whole path up to the sign-in prompt.
   Only the owner signs in. No agent types, reads or prints the sign-in.

### Limits on what leaves a marked agent sandbox

Each limit has a test on a made-up value.

1. The transcript, telemetry and archive of a marked agent sandbox pass a
   filter before storage. The filter knows the forms of a Claude credential. A
   hit removes the value and warns the owner without the value.
2. Only the owner and the service can read the archive. It is never public.
3. The secret scan before a push or a comment from the sandbox also knows these
   forms.

The filter and the scan work on the form of a value. They never read the
credential file. On a hit, the lane stops, and the owner ends the session at
once.

### Limits of the exception

- kore-nonprod only.
- One sandbox first. More sandboxes come only after a report.
- One marked agent sandbox can take many tickets of one lane, each from a
  clean worktree. It never serves two lanes.
- The sandbox ends after 7 days at most.

[Agents run in throwaway Kata Containers agent sandboxes](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
gives each session its own agent sandbox. It ends a held agent sandbox after
2 hours idle or 24 hours alive. For a marked agent sandbox, and for no
other, this record replaces these rules. The reason for many tickets
is that only the owner can sign in. A new agent sandbox for each session needs
the owner each time.

### When a marked agent sandbox ends

Owner-main ruled these end rules on 2026-12-23. Each agent sandbox without the
mark keeps the end after 2 hours idle.

1. The sandbox ends after 24 hours with no work. Work is a command or a model
   call of its lane. An open terminal is not work.
2. The sandbox ends at most 7 days after its start, with work or without work.
3. A marked agent sandbox that waits for its first sign-in ends after 24 hours.
4. The owner can end the sandbox at any time. The list of agent sandboxes warns
   2 hours before an end by rule 1 or rule 2.
5. Each end runs the sign-out first. Then the service confirms the archive,
   and then it deletes the sandbox and its disk. Condition 6 also applies. The
   lane takes no new ticket in the last 2 hours. A ticket that still runs after
   7 days stops with the sandbox.

   If the archive is not confirmed, the sandbox stays signed out, takes no work,
   and the service tries the archive again. If the sign-out fails, the service
   makes a notice at once to end the session.
   [The script of the notices](../../../../tools/agent-runtime-notices/README.md)
   sends it to the owner within about 10 minutes, or 20 minutes if the service
   does not answer.
   In both cases the service deletes the sandbox at the 7 day limit, also with
   no archive. It then tells the owner that the archive is missing.

   The earlier rule was that the service tells the owner at once. No push
   channel to the owner exists, so a script reads the list on a timer.
   Owner-main ruled this route on 2026-12-23.

These rules have a cost. Suspend is off, so an idle marked agent sandbox holds
about 6 GiB of kore-nonprod and a live credential. This is acceptable for one sandbox.
Look again before the second one.

### The risk that stays

After the sign-in, the agent can read the credential. GitHub is an allowed
host. So the credential can reach a transcript, telemetry, the archive or
GitHub. No test can exclude this. The three limits on what leaves the sandbox
lower the risk, and they do not remove it.

A copied credential can stay valid after the sign-out. Owner-main accepts this risk for the first sandbox.

### What this exception replaces

This exception replaces the approved 15 minute trial, and this record cancels
that trial. No issue and no record holds that approval, so this record gives no
link to it. A subscription token behind the credential provider
stays on hold. Kore buys no API key.

## Consequences

- No person signs in with a real account before each of the seven conditions
  and each of the three output limits is in place. This record builds none of
  the conditions, limits or end rules.
- Each other agent sandbox keeps the rule: no token enters it.
- Git holds no copy of the sign-in, not even encrypted.
- Another credential in a sandbox is a violation of this record. A copy of the
  sign-in outside its sandbox is also a violation. Then the lane stops, and the
  owner ends the session at once.
