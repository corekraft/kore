---
status: accepted
scope: platform
summary: Each component of a service states its access as a reach (internal or public) and a caller (user, system, agent or none), and Kore derives the listeners, identity clients, token checks and scopes from it, in place of the gateway field.
date: 2026-12-18
last-verified: 2026-12-18
---

# ADR 0307: Each component states its access as a reach and a caller

Source: [`infra/plans/26-access-and-grants.md` § Decisions](../../infra/plans/26-access-and-grants.md#decisions)

## Context

The service record has one field, `gateway`, set to `internal` or `external`, for the whole service. It says only which network reaches the service. It says nothing about who calls and how the caller proves who it is. Sign-in lives in the app's BFF. The owner wants internal services on the tailnet only, machine and agent callers with real tokens, and a public page with no sign-in. The owner also wants the app to write little and Kore to do the wiring. One service can have two audiences: a browser UI and an API for agents.

## Decision

- **Access on each component.** Each component states `access`: one entry or a list of entries, each written `<reach>-<caller>`, such as `public-user` or `internal-agent`.
- **Reach** is `internal`, the tailnet only, or `public`, the internet and the tailnet. Public includes internal.
- **Caller** is `user`, `system`, `agent` or `none`. `none` stands alone for its reach.
- **Default.** A component with no `access` is `internal-user`. Every `none` entry is written in the record.
- **Scopes.** A component with `system` or `agent` callers states the scopes it offers.
- **Kore derives the rest:** listeners, names, certificates, identity clients, token checks and scopes. The app writes no security code.
- **Open standards only.** The record uses OAuth 2.0, JWT, OIDC, SPIFFE, Gateway API, OpenAPI and MCP terms. No vendor name is in a record, an API field or an error.
- **`public-none` limits.** The external Gateway applies a default rate limit for each address and a body size limit. The record can raise them.
- **Rollout.** The field is built dark and turned on through the flag service on proof.

## Consequences

- `gateway` is retired: `internal` becomes `internal-user` and `external` becomes `public-user`.
- The Undercurrent record changes from `internal` to `public-user`, because Undercurrent serves on its public name.
- A service with two audiences splits them into two components.
- Name serving owns reach. Identity owns caller, scope and grants. The golden path owns the record field.
