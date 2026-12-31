---
status: accepted
summary: For the grant host of one marked agent sandbox, on kore-local and kore-nonprod behind a flag that is off, the egress gateway dials one fixed private address on the Service port of the grant list with no name lookup, passes plain HTTP and adds the Bearer header of the grant outside the sandbox.
date: 2026-12-29
last-verified: 2026-12-29
---

# ADR 0481: The egress gateway adds the grant Bearer header over plain HTTP to the grant host of one sandbox

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [The service gives each actor an egress policy from one host list before the actor runs](0373-the-service-gives-each-actor-an-egress-policy-from-one-host-list-before-the-actor-runs.md)
  - The reason: rule 6 says that the policy passes TLS to each host by its name, on port 443 only. This record changes that rule for the grant host of one marked agent sandbox: the grant host uses the port of its entry in the grant list and no TLS. The flag `agent-runtime-grants` is off.
- [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md)
  - The reason: item 16 says that the gateway opens no TLS traffic and adds no credential, passes a connection only on port 443 and refuses each private address. Item 16 also says that a credential at the gateway needs a new record. This is that record. For the grant host only, the gateway dials the fixed address of the grant entry on its Service port, with no name lookup, admits the pod port of that entry in the network policy, and adds the Bearer credential of that entry outside the sandbox. Each other name keeps the whole rule of item 16.

## Context

- The grant list in git gives one host, a Service port, a pod port, one fixed address and one header for each grant. The first grant is `made-up-payments.kore-credential-provider.svc` on Service port 80 and pod port 8080, at the fixed address `10.96.0.60`, with the header `Authorization`.
- The receiver is a Service inside the cluster. It has a private address and no TLS, so it does not listen on port 443.
- The value of the grant never enters the sandbox. The gateway gets the value from the credential provider and adds it as one header, `Authorization: Bearer <value>`, outside the sandbox.
- [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md) item 16 refuses a private address, a port other than 443 and a credential at the gateway. [The service gives each actor an egress policy from one host list before the actor runs](0373-the-service-gives-each-actor-an-egress-policy-from-one-host-list-before-the-actor-runs.md) rule 6 keeps port 443 only. Both records need this new record for the grant path.
- Until a further record permits more, the value is a made-up one. A real value never goes over a connection without TLS. This path ends when the HTTPS host comes.

## Decision

Behind the flag `agent-runtime-grants`, which is off in each environment, for the grant host of one marked agent sandbox only:

1. The gateway passes plain HTTP on the port of the grant list entry. It adds the header of the entry as a Bearer credential outside the sandbox. The gateway adds no other credential.
2. The gateway dials only the fixed address of the grant entry, on the Service port of the entry. It does no name lookup at run time. Each loopback and link-local address stays refused. A test shows that the gateway refuses the same name at another private address.
3. The gateway lists both the host and the `host:port` form in the cleartext virtual host, so a grant on a port other than 80 reaches its route.
4. A network policy lets the gateway reach only the pods of the test receiver, by label, on the pod port of the grant entry. It refuses each other pod and port.
5. The service reads the grant list and the host list once, at its start. Before each resume, each command and each terminal it reads the egress policy of the agent sandbox back and compares it with these lists. A policy with another host or port starts nothing.
   Item 5 lands with [feat(agent-runtime): a start names one grant and the outbound filter adds it, off](https://github.com/corekraft/kore/pull/9851). Until then no start names a grant.
6. The flag is off in kore-local and kore-nonprod. It is not on in kore-prod. With the flag on, the render for kore-prod ends with an error. With the flag off, kore-prod renders as before.

## Consequences

- Each other name keeps the rules of [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md) item 16 and [The service gives each actor an egress policy from one host list before the actor runs](0373-the-service-gives-each-actor-an-egress-policy-from-one-host-list-before-the-actor-runs.md) rule 6: port 443 only, no private address and no credential.
- A real value, a second grant, an HTTPS host and kore-prod each need their own decision record.
- A grant on a port other than 80 reaches its route because the cleartext virtual host names both the host and the `host:port` form.
