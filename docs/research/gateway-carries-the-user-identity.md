---
summary: Token exchange lets agentgateway pass the user identity to a backend. The OPA authorizer cannot yet decide with the permissions of the user. Recommendation: measure further.
last-verified: 2026-12-23
---

# Research: can the gateway carry the user identity

Ticket: [Research: can the gateway carry the user identity so that an app holds no credential](https://github.com/corekraft/kore/issues/5443). It is part of [Apps hold no credentials: the gateway carries the identity of the user](https://github.com/corekraft/kore/issues/5437). Its idea record is [Apps hold no credentials: the gateway carries the identity of the user](../ideas/0244-apps-hold-no-credentials-the-gateway-carries-the-user.md).

## Question

Can agentgateway and Keycloak carry the identity of the user on each call from an app to a platform backend? Can the OPA authorizer then decide the call with the permissions of that user?

## Answer in short

- The gateway gets the user token by token exchange. agentgateway v1.7.0 has the policy `backendAuth.oauthTokenExchange`. It sends the inbound user token to Keycloak, gets a token for the backend audience, and forwards that token.
- The backend reads the claims of the exchanged token. `sub` names the user. `azp` names the requester client. `aud` names the backend client.
- The OPA authorizer cannot yet decide with the permissions of the user. Its policy in git decides on the source workload and on request context. It reads no user claim.
- Three gaps block a build. First, the agentgateway v1.7.0 token exchange example puts a client secret in the gateway config, and the repository keeps secrets out of git. Second, the authorizer reads no user claim. Third, the platform gateway templates check no token.
- Recommendation: measure further.

## Pinned versions and sources

Pinned versions, from this repository:

- agentgateway v1.7.0. [The catalog](../../infra/catalog/versions.yaml) pins it. [The nonprod mirror values](../../infra/environments/nonprod/values/mirror/agentgateway.yaml) pin the controller and the proxy at v1.7.0 by digest.
- Keycloak 26.8.2. [The catalog](../../infra/catalog/versions.yaml) pins the keycloak-operator at 26.8.2. [The Keycloak image](../../images/keycloak/Dockerfile) pins the server at 26.8.2 by digest.
- OPA 1.22.2. [The authorizer chart values](../../infra/charts/opa-authorizer/values.yaml) pin `openpolicyagent/opa` at tag 1.22.2-envoy, by digest.
- Istio 1.31.4. [The catalog](../../infra/catalog/versions.yaml) pins it.
- provider-keycloak v3.2.3. [The catalog](../../infra/catalog/versions.yaml) pins it. I did not read it.

Sources I read:

- agentgateway at tag v1.7.0: [the RFC 8693 example README](https://github.com/agentgateway/agentgateway/blob/v1.7.0/examples/traffic-token-exchange/oauth-rfc8693/README.md), [its config](https://github.com/agentgateway/agentgateway/blob/v1.7.0/examples/traffic-token-exchange/oauth-rfc8693/config.yaml) and [the extAuthz example README](https://github.com/agentgateway/agentgateway/blob/v1.7.0/examples/traffic-token-exchange/extauthz/README.md).
- In this repository:
  - [Spike: token exchange and the session claim in the identity provider](../domains/identity/spike-token-exchange-and-session-claim.md), which cites the Keycloak 26.8.2 source;
  - [Agents have their own identity for each role and act for a person only by token exchange](../domains/identity/decisions/0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md);
  - [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](../domains/identity/decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md);
  - [Standard token exchange goes ahead, and the session claim comes from a custom mapper in nonprod and prod](../domains/identity/decisions/0320-standard-token-exchange-goes-ahead-and-the-session-claim-comes-from-a-custom-mapper-in-nonprod-and-prod.md);
  - [Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](../domains/identity/decisions/0066-opa-receives-peer-identity-via-xfcc.md);
  - [Enforce workload identity natively before OPA](../domains/identity/decisions/0014-native-identity-before-opa.md);
  - [the authorizer policy](../../infra/charts/opa-authorizer/bundle/policy.rego);
  - [the mesh extension provider](../../infra/environments/common/values/istiod.yaml);
  - [the identity charter](../domains/identity/CHARTER.md);
  - [the reference app server](../../apps/reference/src/server.ts).

I did not open the Keycloak 26.8.2 source. The Keycloak facts below come from the spike. See [Standard token exchange goes ahead, and the session claim comes from a custom mapper in nonprod and prod](../domains/identity/decisions/0320-standard-token-exchange-goes-ahead-and-the-session-claim-comes-from-a-custom-mapper-in-nonprod-and-prod.md).

## How the gateway gets the user token

The gateway uses token exchange (RFC 8693):

1. The app calls the gateway with the user's access token in the `Authorization` header.
2. The gateway posts to the Keycloak token endpoint as a confidential client. It sends the user token as `subject_token` and names the backend client as the audience.
3. The gateway forwards the token that Keycloak returns to the backend host. The policy sits on one backend route, so the route picks the host.

Keycloak conditions, from the spike and [Standard token exchange goes ahead, and the session claim comes from a custom mapper in nonprod and prod](../domains/identity/decisions/0320-standard-token-exchange-goes-ahead-and-the-session-claim-comes-from-a-custom-mapper-in-nonprod-and-prod.md):

- Standard token exchange is on by default in 26.8.2. The feature is `token-exchange-standard:v2`.
- The requester client needs the attribute `standard.token.exchange.enabled` set to `true`. It must be confidential.
- The requester must be in the audience of the subject token. The example meets this, because the inbound token names the requester client in `aud`.
- The new token holds `sub` for the person and `azp` for the requester. It holds no `act`.

The idea record says a credential goes only to its intended host. The v1.7.0 policy binds the token to one backend route. I did not read any other host-binding rule in v1.7.0.

## What the backend reads

- `sub` names the user. The backend uses it to look up the grants of the user.
- `azp` names the requester. The backend can confirm that the call came through the gateway.
- `aud` must name the backend client. The backend or the gateway checks it.
- Groups: the identity charter says that tokens carry the user's groups, through nested realm groups for each sub-organization. I did not check a group claim in a real token.

The OPA authorizer reads different input today. It reads the source workload from the header `x-forwarded-client-cert`. See [Peer identity reaches OPA through XFCC; platform namespaces are exempt from container security](../domains/identity/decisions/0066-opa-receives-peer-identity-via-xfcc.md).

The authorizer also reads the request path and the header `x-kore-authenticated-role`. It does not read a bearer token. The reference app sets that role header itself.

The mesh checks native identity first. OPA decides only on request context. See [Enforce workload identity natively before OPA](../domains/identity/decisions/0014-native-identity-before-opa.md).

## Gaps

1. The gateway's client secret. The v1.7.0 example writes `clientSecret` into the config file. The repository keeps application secrets out of git, and keeps them only in the secrets store ([AGENTS.md](../../AGENTS.md)). The decision is that an in-cluster workload exchanges its ServiceAccount token as a JWT client assertion, with no client secret. That decision is not built yet. See [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](../domains/identity/decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md).

   The v1.7.0 example shows only `clientSecretBasic` and `clientSecretPost`. I did not check whether `clientAuth` accepts a JWT assertion.
2. The authorizer reads no user claim. A decision with the permissions of the user needs two steps. The authorizer reads `sub` and the groups. Then it checks a grant. The repository has no code for either step.
3. The platform gateway templates do not check tokens. The gateway templates in [the platform config chart](../../infra/charts/platform-config/templates/) contain no JWT or ext_authz policy. My search found none. The decision makes the ingress Gateways check tokens. See [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](../domains/identity/decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md).

## Not verified

- No live exchange ran against Keycloak 26.8.2. The Keycloak claims rest on the spike. See [Standard token exchange goes ahead, and the session claim comes from a custom mapper in nonprod and prod](../domains/identity/decisions/0320-standard-token-exchange-goes-ahead-and-the-session-claim-comes-from-a-custom-mapper-in-nonprod-and-prod.md).
- I read the agentgateway v1.7.0 examples and README, not its Rust source.
- I did not check whether the platform gateway applies any token policy at runtime.
- I read the Istio comments in the authorizer policy, not the Istio documentation.
- I did not check a group claim in a token of the platform realm.

## Recommendation

Measure further. Token exchange is a stable feature in the pinned Keycloak, and agentgateway v1.7.0 has a documented policy for it. Three gaps block a build. They are the gateway's client authentication without a stored secret, the authorizer's lack of a user claim, and the missing token check at the gateway. Measure these first:

1. In nonprod, run one exchange with a confidential requester client, a user token and a backend audience. Decode the result. Check `sub`, `azp` and `aud`, and check that `act` is absent.
2. Run agentgateway v1.7.0 with `oauthTokenExchange`, and a requester client that authenticates without a stored secret. If v1.7.0 cannot do this, record that.
3. Count the credential Secrets in the namespace of a test app, with and without the route. This is the measurement of [Apps hold no credentials: the gateway carries the identity of the user](../ideas/0244-apps-hold-no-credentials-the-gateway-carries-the-user.md).
4. Run one allowed call for a user who has a grant. Run one refused call for a user who has none. This needs the authorizer to read the user claim.

This note files no follow-up tickets. The recommendation is measure further, not build.
