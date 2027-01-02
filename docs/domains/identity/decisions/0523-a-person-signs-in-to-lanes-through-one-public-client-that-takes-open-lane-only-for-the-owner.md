---
status: accepted
summary: A person signs in to Lanes through one public client, kore-lanes-person, with the device grant; the client takes the scope open-lane only for a user who holds the realm role lanes-owner, and the flag lanes-person-sign-in is off.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0523: A person signs in to Lanes through one public client that takes open-lane only for the owner

Source: [Wayfinder Identity: let the owner sign in to Lanes](https://github.com/corekraft/kore/issues/10051)

Refines: [Only the owner holds the scope open-lane](0517-only-the-owner-holds-the-scope-open-lane.md) and [The realm platform gives a caller of Lanes its scopes and names the product of a client](0435-the-realm-platform-gives-a-caller-of-lanes-its-scopes-and-names-the-product-of-a-client.md)

## Context

[Only the owner holds the scope open-lane](0517-only-the-owner-holds-the-scope-open-lane.md) says that an agent uses open-lane only with a token that the owner gave it, and that a later Identity slice adds that sign-in. [The realm platform gives a caller of Lanes its scopes and names the product of a client](0435-the-realm-platform-gives-a-caller-of-lanes-its-scopes-and-names-the-product-of-a-client.md) says that no decision yet lets a caller of Lanes act for a person. This record is that decision.

A disposable Keycloak 26.8.2 container, at the pinned digest, gave this result. A user who held the realm role `lanes-owner`, mapped to the scope `open-lane`, got the scope in the token. A user who held no role did not. With the mapping removed, the user without the role got the scope. So Keycloak enforces the owner rule, and Lanes needs no change, because Lanes reads only the `scope` claim. The container's realm was set by a script, not rendered from the chart.

## Decision

- The public client `kore-lanes-person` takes the device grant only. Direct grants, the standard flow, the implicit flow, service accounts and standard token exchange are off.
- The client holds no full scope, so a token carries only the scopes and roles that the client maps.
- A token lives 300 seconds.
- The client has the audience `lanes` and one optional scope, `open-lane`.
- The realm role `lanes-owner` maps to the scope `open-lane`. It is assigned to the owner's Keycloak user id, and to no other user.
- The flag `lanes-person-sign-in` is off in every environment. It needs `lanes-token-scopes`. With the flag off, the client renders with `enabled: false`.
- The value `lanesPersonClient.disabled` takes the client down with the flag on. It is false by default.
- The optional scope `open-lane` renders only when `lanesPersonClient.roleMapperReady` is true. It is false by default.
- The other eight Lanes scopes get no role mapping in this record. Agents share them, and a mapping would remove them from agents. How the owner gets those eight is a later decision. The flag stays off until then.

## Consequences

- A person who signs in without the role gets no `open-lane` in the token, so a request that needs it is refused.
- The value of the owner's user id is empty now. Activation commits the owner's user id to `infra/environments/<env>/values/platform-keycloak.yaml`. An empty or malformed id fails the render.
- The proof for the pull request is a disposable Keycloak with settings set by a script, not rendered from the chart. kore-local must pass before the flag goes on.
- No Lanes route requires `open-lane` yet, so the Lanes answer for that scope is proven by a later slice.
- With the flag off, the client `kore-lanes-person` still renders, with `enabled: false`, so it cannot sign anyone in. Turning the flag off and syncing takes the client back, and no hand delete and no console write is needed.
- The optional scope `open-lane` renders only when `lanesPersonClient.roleMapperReady` is true. That value is false by default, so the scope is withheld until the role mapper `lanes-owner-open-lane` is Ready in that environment. Argo CD does not wait for the mapper's Ready condition, so the value is set by hand after that check. `kore platform up` installs this chart with helm, and helm does not check the role mapper's Ready condition, so this record keeps the value set by hand after that check.
- The proof of this record runs in disposable containers with a test user created there. It does not turn the flag on in kore-local and it does not use the owner's Keycloak user id.
