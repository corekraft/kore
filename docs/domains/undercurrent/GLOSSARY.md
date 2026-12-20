---
status: active
summary: The terms Undercurrent uses as a platform service, from Undercurrent itself to agent, agent state, subject and subject kind; the terms of its screen stay in Cockpit.
last-verified: 2026-12-18
---

# Undercurrent glossary

The terms this domain defines for Undercurrent as a platform service
([Undercurrent is a platform service that keeps the records of every subject Kore runs](../../decisions/0306-undercurrent-is-a-platform-service-that-keeps-the-records-of-every-subject-kore-runs.md)). The terms of its main screen, from the
cockpit and the registered service to the record and the subject key, are in
[Cockpit](../cockpit.md). They move here in a later change, because code links
to that file. No term here is listed under the context map's
[Terms with two meanings](../terms-with-two-meanings.md).

**Undercurrent**:
The platform service that keeps the records of everything that Kore runs and shows them, so that the owner sees at a glance what works, what does not work and how far the work is. It is a platform service like the identity service and the flag service: a person and an agent use the same API.
_Avoid_: Dashboard, monitoring app, status page

**Agent**:
A non-human, autonomous worker, driven by a large language model, that does work for the owner: it gathers requirements, divides them, develops, tests, deploys or decides as a domain expert. It is the general term for every autonomous worker of the factory.
_Avoid_: Bot, AI, worker (alone)

**Agent state**:
The state of one agent now: working, waiting, blocked, silent, done or failed. Waiting means it waits on a recorded request to another agent. Silent means it is registered but shows no activity past its promised time; silent is grey and never green.
_Avoid_: Agent health, agent status

**Subject**:
Anything about which Undercurrent keeps records: a product, a domain, a capability, a service, an agent, a lane, a feature, an idea, a plan, a step, a database, a backup or a drill. Each subject has one subject kind, one subject key and its aliases. A subject joins Undercurrent when its owner registers it; Undercurrent does not search for subjects.
_Avoid_: Entity, asset, resource (alone)

**Subject kind**:
One entry in the closed list of the kinds of subject. A new kind needs a change to the list, so that a person and an agent know what can appear.
_Avoid_: Type, category
