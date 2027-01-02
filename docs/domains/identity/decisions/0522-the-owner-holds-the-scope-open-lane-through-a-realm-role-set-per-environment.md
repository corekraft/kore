---
status: accepted
summary: Keycloak gives the scope open-lane only to a user who holds the realm role lanes-owner; the chart assigns that role to one owner user id set per environment, and no client is created by this part.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0522: The owner holds the scope open-lane through a realm role set per environment

Source: [Build Wayfinder: the trusted, ordered work of each lane](../../../../infra/plans/29-wayfinder.md)

Refines: [Only the owner holds the scope open-lane](0517-only-the-owner-holds-the-scope-open-lane.md)

## Context

[Only the owner holds the scope open-lane](0517-only-the-owner-holds-the-scope-open-lane.md) says that only the owner holds the scope `open-lane`. It does not say how Keycloak decides that. Keycloak issues an optional client scope only when the user holds a role that the scope maps to. [Wayfinder Identity: let the owner sign in to Lanes](https://github.com/corekraft/kore/issues/10051) needs that rule before a person can sign in.

## Decision

- The realm role `lanes-owner` is mapped to the client scope `lanes-scope-open-lane`. A user who holds the role gets the scope in the token. A user who does not hold it does not.
- The chart assigns the role to one user, the owner. The user id comes from the chart value `lanesPersonClient.ownerUserId`. The value is empty now, in the chart and in every environment values file, so no real person is named in the repository. Activation commits the owner's Keycloak user id to the environment's values file, `infra/environments/<env>/values/platform-keycloak.yaml`, in the same change that turns the flag on there. The render error names that file.
- With the flag `lanes-person-sign-in` on and the value empty or not a UUID, the render fails. The message names the value to set.
- The flag stays off in every environment. This part creates no client. The client that asks for the scope comes in a later part, and its decision is recorded there.
- Assigning the role uses the role's user mapping with `exhaustive` set to false. Other roles held by the owner are kept.

## Consequences

- Keycloak enforces the rule. Lanes needs no change, because Lanes reads the `scope` claim and Keycloak puts `open-lane` in that claim only for the role holder.
- A person who signs in without the role does not get the scope. A disposable Keycloak 26.8.2 check showed this. The check set up the realm with a script, not from the chart, and Lanes did not run. Lanes has no route that requires `open-lane` yet, so the check of what Lanes does with the scope is left to a later slice.
- Turning the flag off does not take the role back. The objects carry `Prune=false` and their management policies have no `Delete`, so the sync keeps them, and Crossplane keeps the assignment in Keycloak. Changing `lanesPersonClient.ownerUserId` does not remove the role from the old user either.
- To take the role back, in this order: first turn `lanes-person-sign-in` off in the environment and wait for the sync, because with the flag on Argo CD renders the objects again; to replace the owner id instead, sync the new id first. Then delete the Roles object `lanes-owner-roles` and the RoleMapper `lanes-owner-open-lane` from the cluster, so that Crossplane stops enforcing the role; then, in the Keycloak admin console of the realm `platform`, remove `lanes-owner` from the user. The order matters, because Crossplane would add the role back while the Roles object still exists. This step is not yet checked in a live run, so it must be checked in kore-local before the flag goes on in any environment.
- Before the flag goes on in an environment, the kore-local run of the chart must pass.
