---
status: accepted
summary: A marked agent sandbox can have one worker identity grant, and the egress gateway adds its value outside the sandbox, so the value never enters the sandbox.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0441: A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
  - The reason: a start with `signIn` true asks for no worker identity, and this record changes that for one grant.
- [While the service has no archive adapter, a marked agent sandbox ends with no archive and no unmarked one starts](0375-while-the-service-has-no-archive-adapter-a-marked-agent-sandbox-ends-with-no-archive-and-no-unmarked-one-starts.md)
  - The reason: a start with `signIn` true asks for no worker identity, and this record changes that for one grant.
- [The service gives each actor an egress policy from one host list before the actor runs](0373-the-service-gives-each-actor-an-egress-policy-from-one-host-list-before-the-actor-runs.md)
  - The reason: this record changes rules 1, 4 and 6 of that record, for the grant host of one marked agent sandbox only, behind the flag that is off. Rule 1 says that the host list is the only source of hosts. This record adds the grant list in git as a second source, for the grant host only. Still no API takes a host. Rule 4 makes the read-back compare the policy with both lists, the host list and the grant list. Without that rule, an unknown host passes unseen, or the service refuses each start with a grant. Rule 6 lets the grant host use the port of its list entry and no TLS, for a made-up value only. This record names no change to rule 5: it stays in force for each sandbox.
- [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)
- [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md)

## Context

- [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md) permits one credential inside one marked agent sandbox: the Claude sign-in. For each other credential, no token enters.
- [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md) says that the egress gateway adds no credential, and that a credential at the gateway needs a new record. This is that record.
- A marked agent sandbox gets no worker identity today. Its work can need one secret of the Secrets API.
- The record [A worker identity is a Grants record that ends with its sandbox](../../identity/decisions/0333-a-worker-identity-is-a-grants-record-that-ends-with-its-sandbox.md), rule 4, and its code already end the identity at the latest 24 hours after the request and never renew it. Nothing changes there.

## Decision

1. A marked agent sandbox can have a worker identity with **one** grant.
2. The value of the grant never enters the sandbox. The egress gateway gets it from the credential provider and adds it as one header, outside the sandbox. This changes rule 16 of [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md) for this one rule of one sandbox. The gateway still adds no other credential.
3. The caller of a start names the grant only. A list in git gives the one host, the port and the header of each grant. A caller cannot set them. The service refuses a start whose grant has no entry in the list.
4. Grants decides if the suborg can have the grant. A refusal starts no sandbox. For a made-up value the approval of Grants is enough. For a real value the owner says yes to each grant.
5. The identity ends with the sandbox, and at the latest 24 hours after the request. It is not renewed. After that the grant stops: the provider refuses, and the sandbox goes on without it. Work that needs the grant longer starts in a new sandbox. A renewal needs its own record.
6. A host is in the list only if it never returns the header of a request. This includes error answers. The gateway follows no redirect with the header. A test of each entry shows the answer, an error answer and a redirect.
7. The sign-in rule of [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md) does not change, as the pointer inside that record says. Only condition 5 changes, as item 9 states. The agent sandbox still holds one credential.
8. Until a further decision record permits more, the grant value is a made-up one that starts with `made-up-`. The credential provider gives out only a value that starts with `made-up-`. It refuses each other value, on each connection, and its log names the grant and never the value. A test shows the refusal. The host is a test receiver inside the cluster. Environments: kore-local and kore-nonprod, behind a flag that is off. Not kore-prod.
9. The grant needs these changes to earlier records. Each change applies only to the grant host of one marked agent sandbox. It applies on kore-local and kore-nonprod, behind the flag that is off. Every other name keeps the whole rule.

   - Rule 16 of [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md) passes a connection only on port 443. For the grant host, the port is the port of its list entry.
     - The reason: the test receiver is inside the cluster and has no TLS, so it does not listen on port 443.
   - Rule 16 refuses each private address. For the grant host only, the gateway accepts a private address. Each loopback and link-local address stays refused.
     - The grant host is the full Service name of the test receiver. The gateway accepts only the address of that Service and the one port of the list entry. A network policy lets the gateway reach, for this rule, only the pods of the test receiver on that port. A test shows that the gateway refuses the same name with a different private address.
     - The reason: the test receiver is inside the cluster, so its address is private. A name can point to any address in the cluster, including the API server.
   - Condition 5 of [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md).
     - It names the only hosts that the marked agent sandbox reaches. The grant host is one more host, and each such host needs the approval of owner-main.
     - The reason: the sandbox must reach the grant host, so that host must be on the list that owner-main approves.
   - Rule 16 of [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md) has `egress.hosts`. Platform up gives the gateway the host and the port of each entry of the grant list. The host and the port come as a value of its own, and never in `egress.hosts`. This happens only while the flag is on. With the flag off, the list is empty and the gateway is as today.
     - The limit: the gateway admits the name. The egress policy of the actor decides which sandbox may use it. The policy of the sandbox itself refuses a sandbox with no grant. A test shows this refusal.

   This path has no TLS. A real value never goes over a connection without TLS. So this item holds only for a made-up value. It ends when the HTTPS host comes.

10. Before each resume, each command and each terminal, the service reads the egress policy back and compares it with both lists: the host list of [The service gives each actor an egress policy from one host list before the actor runs](0373-the-service-gives-each-actor-an-egress-policy-from-one-host-list-before-the-actor-runs.md) and the grant list of rule 3. The policy must equal the host list plus the host and port of the entry of this sandbox's own grant. With no grant, the policy must equal the host list only. Any other policy starts nothing. Without this rule, an unknown host passes unseen, or the service refuses each start with a grant.

## What the agent can do, and the risk that stays

The agent can send any request to the one host, and each request carries the grant. It can do this as often as it wants while the identity lives. Text of a ticket can tell it to. So a grant gives the agent the rights of that grant at that host, not only the one use that the ticket means. The filter on the result and the revoke do not remove this risk. A real value needs a grant whose rights at the host are as small as the work, and its own decision.

## Consequences

- [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md) and [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md) point to this record.
- A real value, a second grant, an HTTPS host (the gateway then ends TLS) and prod each need their own decision.
