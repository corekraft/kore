---
status: active
summary: The terms the Agent runtime uses in its own sense, from the agent runtime itself to the agent sandbox, its holder and the warm pool; it uses the app model's grant with its shared meaning.
last-verified: 2026-12-19
---

# Agent runtime glossary

The terms this domain defines. From the [app model](../app-model.md) it uses
the grant with its shared meaning. An agent sandbox is the caller. It may
reach only what its grants allow.

**Agent runtime**:
The Kore product that runs agents in a locked-down place on a Kore cluster,
where each agent gets only what its grants allow. It is offered to tenants as a
first-class product, and the factory's own lanes use it the same way, as the
`factory` suborg.
_Avoid_: Agent substrate, agent host, runner

**Agent sandbox**:
One throwaway microVM that runs one agent session, with its own terminals, and
that no other agent sandbox can see. It belongs to one suborg, and nothing on
its disk outlives it. A marked agent sandbox is the one exception to one
session.
_Avoid_: Sandbox (alone), session VM, actor, box

**Marked agent sandbox**:
An agent sandbox with the mark for sign-in, which its start sets. The owner
signs in to Claude Code in it, and it takes many tickets of one lane. See
[The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](decisions/0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md).
_Avoid_: Signed-in sandbox

**Holder**:
The session or person that uses an agent sandbox at the moment, and so may
steer it through a grant. An agent sandbox in the warm pool has no holder. A
holder that is an agent client does not steer a marked agent sandbox. It gives
work by ticket number only. See
[agent-runtime does all of GitHub for a marked agent sandbox, and a result reaches kore only after a reader accepts it](decisions/0360-agent-runtime-does-all-of-github-for-a-marked-agent-sandbox-and-a-result-reaches-kore-only-after-a-reader-accepts-it.md).
_Avoid_: Owner, tenant, user

**Warm pool**:
The agent sandboxes that are started before any session asks for one, so that
a session gets one at once.
_Avoid_: Worker pool, pre-provisioned pool
