---
summary: An outside person gets a grant to one app only. One option to measure first holds that person in the platform realm, in a group of its own; where outside people live is not decided. The owner removes the grant. Recommendation: measure further.
last-verified: 2026-12-23
---

# Research: an access model for people outside the organization

Ticket: [Research: an access model for people outside the organization](https://github.com/corekraft/kore/issues/5478). It is part of [Share an app with people outside the organization](https://github.com/corekraft/kore/issues/5467). Its idea record is [Share an app with people outside the organization](../ideas/0259-share-an-app-with-people-outside-the-organization.md).

## How Keycloak holds outside users

Three options are open. Each one uses the pinned Keycloak 26.8.2.

- **The outside-group option.** The same realm, with a group of its own. The person is a user in the `platform` realm. A group holds only outside users. The identity charter says that the realm's organizations and groups have one owner. It also says that tokens carry the user's groups. The cost is that the platform realm holds people who are not in the organization.
- **The Organizations option.** The same realm, with Keycloak Organizations. Keycloak Organizations holds the members. The identity charter says nothing about this feature. It names the Organization API instead. That API is Kore's own. A Crossplane Keycloak provider works behind it.

   The Organizations option has two open checks. I did not check the state of the Organizations feature at 26.8.2. I did not check whether it accepts a member outside the organization.

- **The separate-realm option.** A separate realm for each outside audience. Each audience gets its own realm and issuer. The cost is one more issuer, and one more identity provider config for each app. The proposed decision [Give each tenant its own Keycloak with groups mirroring organizations](../domains/identity/decisions/0040-keycloak-human-identity.md) takes this route for tenants. This option contradicts [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](../domains/identity/decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md), which accepts one realm and one issuer, and the identity charter, which does not offer trust in any identity issuer but the platform's. Choosing this option needs a new or refined decision.

## Access an outside user gets

- A grant to one app only. The grant follows the access model of [Apps are private by default](../ideas/0248-apps-are-private-by-default.md).
- No grant to other apps. No membership of the organization.
- A call from the person needs a grant. Every call needs an identity and a grant. See [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](../domains/identity/decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md).

## How the owner removes access

1. The owner removes the grant with one call to the Grants API: `POST /api/v1/grants/{id}/revoke`. The idea expects one call for this.
2. The owner removes the person from the outside group, under the outside-group option. The Organization API owns the realm's groups, so the removal goes through it. I did not check that the Organization API offers this removal. Under the Organizations option and the separate-realm option, the owner disables the person.
3. The access ends within the token lifetime, which is five minutes. That is the intended design. The revoke call is not yet connected to Keycloak. The Grants app wires a recording stand-in identity provider, `RecordingIdentityProvider`. See [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](../domains/identity/decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md).

The revoke call exists in the Grants app. The grant request has a delete call too. I did not read whether that call ends the grant.

## Recommendation: measure further

Measure further. Two checks decide between the three options, and I did not run either one. The first is the state of Keycloak Organizations at 26.8.2. The second is whether a person outside the organization can sign in to the platform realm. For the first measurement, use the outside-group option. It needs no new realm and no new issuer.

## Follow-up tickets, not filed

This note files no ticket. Each follow-up below needs a new ticket:

- Measure: an outside test user in a group of the platform realm opens one app only.
- Measure: removing an outside grant ends access within the five-minute token lifetime.
- Measure: Keycloak 26.8.2 Organizations holds an outside member who signs in.
- Decide: where outside people live, in the platform realm or in a separate realm.

## Sources

Read in this repository:

- [the identity charter](../domains/identity/CHARTER.md), its lines about the one realm, the owner of organizations and groups, and the groups claim;
- [Share an app with people outside the organization](../ideas/0259-share-an-app-with-people-outside-the-organization.md);
- [Apps are private by default](../ideas/0248-apps-are-private-by-default.md);
- [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](../domains/identity/decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md);
- [Give each tenant its own Keycloak with groups mirroring organizations](../domains/identity/decisions/0040-keycloak-human-identity.md);
- the Grants app: [the decisions controller](../../apps/grants/src/main/kotlin/dev/kore/grants/api/DecisionsController.kt), which holds the revoke call, and [the grant requests controller](../../apps/grants/src/main/kotlin/dev/kore/grants/api/GrantRequestsController.kt), which holds the delete call.

Pinned version, from [the catalog](../../infra/catalog/versions.yaml): Keycloak operator 26.8.2.

Not verified:

- The Keycloak 26.8.2 source and documentation. The GitHub API was rate limited at 08:09Z, so I did not read the Organizations feature.
- Whether a person outside the organization can sign in to the platform realm.
- Whether a grant can name an outside person as its caller. Whether the revoke call ends that person's access. I did not run either check.
