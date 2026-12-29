---
status: accepted
summary: A person signs in to the public client kore-grants-cli with the device code, and its token holds the audience grants and no kore_suborg. An agent client may take the audience grants, with a suborg and no product and no scopes. Both render only behind the flag grants-caller-clients, which is off in local and nonprod.
date: 2026-12-29
last-verified: 2026-12-29
---

# ADR 0467: The public client kore-grants-cli and the audience grants sit behind the flag grants-caller-clients

Source: [Grants names the caller of each route](https://github.com/corekraft/kore/issues/9232)

## Context

Grants has to name the caller of each route. A person and a workload reach Grants by different tokens. A person has no home suborg, so the token of a person must not carry kore_suborg. A workload or an agent has a home suborg, and its token carries it.

The platform realm had no client for a person who asks Grants for a grant from the Kore CLI. It had no agent client with the audience grants.

## Decision

- The platform realm declares one public client, kore-grants-cli. It takes the device authorization grant only, with no client secret. Its access token holds the audience grants. It holds no kore_suborg.
- The public client takes the limits of the kore-terminal client. The access token lasts 300 seconds. The client takes refresh tokens. Its default scope is basic only. Its optional scopes are address, phone and microprofile-jwt. So a person cannot ask for offline_access and get a long-life token.
- An agent client may take the audience grants. Such a client names a suborg, and it names no product and no scopes. The chart refuses the audience grants for any other case.
- The flag grants-caller-clients controls both. While it is off, the chart renders neither the public client nor an agent client with the audience grants. The chart refuses such an agent client with a message that names the flag.
- The flag applies to local and nonprod only, and it is off in both. No overlay names a real caller of Grants.

## Consequences

- A person's token carries the audience grants and no suborg. The check of Grants decides the person from the subject of the token, not from a suborg claim.
- A change of the flag, or of the public client, goes through a pull request and the gates. It takes the same path as any other declaration of the platform realm.
- The access policy of the Grants pods and the list of its callers are not part of this decision. A separate change holds them, [The Grants chart admits calls from listed namespaces only](https://github.com/corekraft/kore/issues/9709).
