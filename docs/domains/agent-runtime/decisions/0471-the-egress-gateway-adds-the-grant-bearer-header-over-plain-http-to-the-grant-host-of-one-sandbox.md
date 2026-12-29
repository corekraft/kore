---
status: accepted
summary: For the grant host of one marked agent sandbox, on kore-local and kore-nonprod behind a flag that is off, the egress gateway accepts a private address, passes plain HTTP on the port of the grant list and adds the Bearer header of the grant outside the sandbox.
date: 2026-12-29
last-verified: 2026-12-29
---

# ADR 0471: The egress gateway adds the grant Bearer header over plain HTTP to the grant host of one sandbox

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [The service gives each actor an egress policy from one host list before the actor runs](0373-the-service-gives-each-actor-an-egress-policy-from-one-host-list-before-the-actor-runs.md)
  - The reason: rule 6 says that the policy passes TLS to each host by its name, on port 443 only. This record changes that rule for the grant host of one marked agent sandbox: the grant host uses the port of its entry in the grant list and no TLS. The flag `agent-runtime-grants` is off.
- [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md)
  - The reason: item 16 says that the gateway opens no TLS traffic and adds no credential, passes a connection only on port 443 and refuses each private address. Item 16 also says that a credential at the gateway needs a new record. This is that record. For the grant host only, the gateway accepts a private address and the port of the grant entry, and it adds the Bearer credential of that entry outside the sandbox. Each other name keeps the whole rule of item 16.

## Context

- The grant list in git gives one host, one port and one header for each grant. The first grant is `recording-api.kore-credential-provider.svc` on port 80 with the header `Authorization`.
- The receiver is a Service inside the cluster. It has a private address and no TLS, so it does not listen on port 443.
- The value of the grant never enters the sandbox. The gateway gets the value from the credential provider and adds it as one header, `Authorization: Bearer <value>`, outside the sandbox.
- Record 0368 item 16 refuses a private address, a port other than 443 and a credential at the gateway. Record 0373 rule 6 keeps port 443 only. Both records need this new record for the grant path.
- Until a further record permits more, the value is a made-up one. A real value never goes over a connection without TLS. This path ends when the HTTPS host comes.

## Decision

Behind the flag `agent-runtime-grants`, which is off in each environment, for the grant host of one marked agent sandbox only:

1. The gateway passes plain HTTP on the port of the grant list entry. It adds the header of the entry as a Bearer credential outside the sandbox. The gateway adds no other credential.
2. The gateway accepts the private address of the Service. Each loopback and link-local address stays refused. A test shows that the gateway refuses the same name with a different private address.
3. The gateway lists both the host and the `host:port` form in the cleartext virtual host, so a grant on a port other than 80 reaches its route.
4. A network policy lets the gateway reach only the pods of the test receiver, by label, on the port of the grant entry. It refuses each other pod and port.
5. The service reads the grant list and the host list back before each resume, each command and each terminal. A policy with another host or port starts nothing.
6. The flag is off in kore-local and kore-nonprod. It is not on in kore-prod.

## Consequences

- Each other name keeps the rules of record 0368 item 16 and record 0373 rule 6: port 443 only, no private address and no credential.
- A real value, a second grant, an HTTPS host and kore-prod each need their own decision record.
- A grant on a port other than 80 reaches its route because the cleartext virtual host names both the host and the `host:port` form.
