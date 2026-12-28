---
status: accepted
summary: A marked agent sandbox can have one worker identity grant, and the egress gateway adds its value outside the sandbox, so the value never enters the sandbox.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0441: A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md)

## Context

- [The sign-in exception](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md) permits one credential inside one marked agent sandbox: the Claude sign-in. For each other credential, no token enters.
- [The record of the Substrate install](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md) says that the egress gateway adds no credential, and that a credential at the gateway needs a new record. This is that record.
- A marked agent sandbox gets no worker identity today. Its work can need one secret of the Secrets API.

## Decision

1. A marked agent sandbox can have a worker identity with **one** grant.
2. The value of the grant never enters the sandbox. The egress gateway gets it from the credential provider and adds it as one header, outside the sandbox. This changes rule 16 of the install record for this one rule of one sandbox. The gateway still adds no other credential.
3. The caller of a start names the grant only. A list in git gives the one host, the port and the header of each grant. A caller cannot set them. The service refuses a start whose grant has no entry in the list.
4. Grants decides if the suborg can have the grant. A refusal starts no sandbox. For a made-up value the approval of Grants is enough. For a real value the owner says yes to each grant.
5. The identity ends with the sandbox, and it lives 24 hours at most. A sandbox that lives longer gets a new identity before the old one ends. A revoke stops the next request: the provider reads the worker record for each request and keeps no value.
6. A host is in the list only if it never returns the header of a request. This includes error answers. The gateway follows no redirect with the header. A test of each entry shows the answer, an error answer and a redirect.
7. The sign-in exception does not change. The agent sandbox still holds one credential.
8. Until the owner gives a further yes, the grant value is a made-up one that starts with `made-up-`. The host is a test receiver inside the cluster. Environments: kore-local and kore-nonprod, behind a flag that is off. Not kore-prod.

## What the agent can do, and the risk that stays

The agent can send any request to the one host, and each request carries the grant. It can do this as often as it wants while the identity lives. Text of a ticket can tell it to. So a grant gives the agent the rights of that grant at that host, not only the one use that the ticket means. The filter on the result and the revoke do not remove this risk. A real value needs a grant whose rights at the host are as small as the work, and its own decision.

## Consequences

- The record of the install and the sign-in exception point to this record.
- A real value, a second grant, an HTTPS host (the gateway then ends TLS) and prod each need their own decision.
