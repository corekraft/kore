---
status: proposed
summary: kore login signs a person in with the device authorization grant as the public client kore-cli, which holds no secret and writes no token to a file.
date: 2026-12-20
last-verified: 2026-12-20
---

# ADR 0325: The Kore CLI logs a person in with the device authorization grant and a public client

Source: [`infra/plans/26-access-and-grants.md` § Decisions](../../../../infra/plans/26-access-and-grants.md#decisions)

## Context

The deploy gate of Kore needs a short-lived token that names the scopes of one product. The owner decided on [Capability request: kore login starts the device authorization grant and gives the deploy gate a short-lived token](https://github.com/corekraft/kore/issues/7804) that a person logs in to the Kore CLI with the device authorization grant through Keycloak, and that the decision is final. The open question on how the deploy gate reaches the real APIs is [Decision: How does the deploy gate of Kore reach the real Undercurrent API and the real flag service API? Which part must the owner decide?](https://github.com/corekraft/kore/issues/7792).

Identity provides the client that this grant uses, in [feat(identity): the identity client of the Kore CLI with the device authorization grant and no secret](https://github.com/corekraft/kore/issues/7803). That client is named `kore-cli`, with the device-code credential and no roles.

## Decision

- `kore login` signs a person in with the device authorization grant. It starts the grant at the identity provider that its `--issuer` names.
- The client is the public client `kore-cli`. It holds no client secret. The CLI reads no secret from an environment variable, a file or a flag.
- The CLI keeps the token for its short life only, in memory. The CLI writes the token to no file of the repository.

## Consequences

- A change to the CLI cannot add a client secret without a new decision. The contract tests of the command must show that it reads no secret and that no file of the repository holds the token.
- The grant runs only behind the feature flag `kore-login`, which stays off in every environment overlay until it is activated.
- Keycloak must allow the device grant for `kore-cli`. Identity owns that setting, and the grant refuses with a message that names the client when Keycloak refuses it.
