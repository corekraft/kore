---
status: accepted
summary: Each environment file gives the fixed address of each sandbox grant in sandboxGrantAddresses, inside the service CIDR of that environment, and the grant list holds no address.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0509: Each environment gives the fixed address of each sandbox grant, inside its service CIDR

Refines:

- [The egress gateway adds the grant Bearer header over plain HTTP to the grant host of one sandbox](0481-the-egress-gateway-adds-the-grant-bearer-header-over-plain-http-to-the-grant-host-of-one-sandbox.md)
  - The reason: [The egress gateway adds the grant Bearer header over plain HTTP to the grant host of one sandbox](0481-the-egress-gateway-adds-the-grant-bearer-header-over-plain-http-to-the-grant-host-of-one-sandbox.md). Record 0481 put one fixed address in the grant list. One address cannot serve each environment, because each environment has its own service CIDR. The address must lie inside the service CIDR of its environment, so the gateway reaches a Service of that cluster. This record moves the address to `sandboxGrantAddresses` in each environment file and refuses an address outside the service CIDR.

## Context

- [The egress gateway adds the grant Bearer header over plain HTTP to the grant host of one sandbox](0481-the-egress-gateway-adds-the-grant-bearer-header-over-plain-http-to-the-grant-host-of-one-sandbox.md). It puts one fixed address in the grant list in git.
- Each environment has its own service CIDR: local uses 10.96.0.0/12 and nonprod uses 10.43.0.0/16. One fixed address cannot lie in every such range. An address outside the service CIDR can name a node or a public address, not a Service of that cluster.

## Decision

Each environment file gives the fixed address of each grant in `sandboxGrantAddresses`. The chart and `sandbox-grants-load.ts` require the address to lie inside the service CIDR of the environment. They refuse loopback, link-local, an address outside the CIDR and port 443. They do not check that the CIDR is private. Each environment file gives a private CIDR today, so a public address lies outside it.

A grant needs an address while the flag `agent-runtime-grants` is on. The loader refuses the flag before it reads any address when the flag manifest marks the flag not applicable to the environment. With the flag off, the render is byte for byte the same.

## Consequences

- The grant list holds no address now.
- Nonprod and prod give no address yet.
