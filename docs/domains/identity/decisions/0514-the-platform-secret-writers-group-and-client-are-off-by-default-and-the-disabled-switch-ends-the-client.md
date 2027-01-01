---
status: accepted
summary: The platform secret writers group and client are off by default, and the disabled switch ends the client.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0514: the platform secret writers group and client are off by default, and the disabled switch ends the client

Source: [the group and client for the owner's platform write role](https://github.com/corekraft/kore/issues/10029).

## Context

[The group and client for the owner's platform write role](https://github.com/corekraft/kore/issues/10029) give the platform write role its group and client. Owner-main owns that decision.

The platform Keycloak chart creates them in [platform-secret-writers.yaml](../../../../infra/charts/platform-keycloak/templates/platform-secret-writers.yaml).

## Decision

1. The chart creates the Keycloak group `platform-secret-writers` in realm `platform`.
2. The chart creates one public client, `platform-secret-writers`. The client has the device grant, no service account and no other flow.
3. An audience mapper and a group membership mapper give the write role its token claims. The group membership mapper sets `fullPath` to false.
4. The flag `platformSecretWriters.enabled` is false by default.
5. The switch `platformSecretWriters.disabled` ends the client (`enabled` false) and keeps every object. The switch does not delete any object.
6. The fail guards for `clientId` and `audience` apply when `enabled` or `disabled` is true.

## Reasons

- [The group and client for the owner's platform write role](https://github.com/corekraft/kore/issues/10029) give the write role its group and client, and owner-main owns that decision.
- The flag is off by default, so no environment gets the client until its flag is turned on.
- The switch keeps every object, so ending the client leaves the group and the mappers in place.
- The fail guards refuse a render with an empty `clientId` or `audience` whenever the flag or the switch is on.
- A person signs in, so the client is public. It has the device grant only and no service account. The chart holds no client secret.
- The group membership mapper sets `fullPath` to false, because the secrets verifier matches the bare group name.

## Consequences

- When the flag is on, the chart renders the group, the client and both mappers.
- When the switch is on, the client is disabled and every object stays.
- A render with an empty `clientId` or `audience` fails while the flag or the switch is on.
- Turning `platformSecretWriters.enabled` off after it was on does not end the client. The chart then renders no object, and Prune is false, so Keycloak keeps the client enabled. Only `platformSecretWriters.disabled` set to true ends the client.
- The `clientId` and the audience must stay set while the flag or the switch is on.
- The group alone and the client alone give no right. The platform table of the secrets API needs both. That code is not on main yet.
