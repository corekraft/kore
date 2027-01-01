---
status: accepted
summary: The chart renders a federated-jwt agent client only as a test client, while the flag lanes-token-scopes and the chart value allowTestClients are on, and each test client signs in with the token of its own ServiceAccount.
date: 2026-12-29
last-verified: 2026-12-29
---

# ADR 0475: A federated-jwt agent client is a test client of local that signs in with its ServiceAccount token

Source: [feat(identity): two test clients on kore-local give a Lanes session and its envoy a token](https://github.com/corekraft/kore/issues/9738)

## Context

The platform realm declares agent clients from `agentClients` in each environment. Each client takes the credential `client-secret`, which the chart stores in an ExternalSecret. [The Lanes service signs in with its ServiceAccount token and no stored secret](0434-the-lanes-service-signs-in-with-its-serviceaccount-token-and-no-stored-secret-through-one-client-of-the-realm-platform-behind-a-flag-that-is-off.md). It uses the credential `federated-jwt`. kore-local declares no client for the Lanes audience, so a session on kore-local gets no token for the Lanes API.

## Decision

1. The chart takes the credential `federated-jwt` for an agent client only when the client is a test client. A test client takes only `federated-jwt`, and the chart refuses each other credential mode for it. Such a client:
   - has a name that starts with `test-`;
   - has the audience `lanes`;
   - names one product;
   - has a clientId that is the SPIFFE id of the ServiceAccount of its own name in the release namespace, `spiffe://<trust domain>/ns/<release namespace>/sa/<client name>`.
2. A client takes one exact ServiceAccount. The chart refuses a pattern and a wildcard.
3. A test client renders only while the flag `lanes-token-scopes` is on, because the sign-in needs this flag. It also needs the chart value `allowTestClients` set to true. Only the local overlay sets that value. The chart refuses a test client while `allowTestClients` is false, with the flag on or off. A spec reads each overlay on disk and fails when another overlay sets `allowTestClients`, or names a client that starts with `test-`.
4. A test client has no client secret and no ExternalSecret. The chart renders a ServiceAccount of its name in the release namespace, with `automountServiceAccountToken` set to `false`.
5. A test client gets the default scope `basic` only, from a ClientDefaultScopes of its own. The token holds only the Lanes scopes that the client names, and it keeps the claim `sub`.
6. The chart refuses `device-code`, and it refuses `federated-jwt` for each client that is not a test client. Other agent clients do not change.
7. The chart renders one Kubernetes identity provider, `lanes-service-kubernetes`, when a Lanes client is on, or when a test client renders while the flag `lanes-token-scopes` is on. Its issuer is `lanesServiceClient.issuer`. An empty issuer fails the render, with the flag on or off.

A session gets the token in this way:

1. It runs `kubectl create token <client name> -n keycloak --audience <realm issuer>`. The realm issuer is `https://<keycloak host>/realms/platform`.
2. It sends a request to the token endpoint of the platform realm with the grant `client_credentials`.
3. It sets `client_assertion_type` to `urn:ietf:params:oauth:client-assertion-type:jwt-bearer`, and `client_assertion` to the token from step 1.
4. It sets the parameter `scope` to the scopes that the client names.

## Reasons

- A test client needs a token without a stored secret. The cluster issues a ServiceAccount token. The token is short-lived.
- A name prefix, one audience and one product keep a test client narrow and easy to find.
- The render in each other environment stays the same. The chart value `allowTestClients`, which only the local overlay sets, keeps a test client out of nonprod and production.
- The flag `lanes-token-scopes` gates each test client with the Lanes scopes that the sign-in takes, so both switch together.

## Consequences

- Each test client is a Keycloak client with no secret. Each one needs a ServiceAccount in the namespace `keycloak`.
- The chart does not set the audience of a token. The session sets it in step 1 of the token path.
- The sign-in has no test on a cluster yet.
- Each other environment renders the same objects as before this record.
- kore-local renders no test client while the flag `lanes-token-scopes` is off there. The flag is off in the local overlay today, so a test client reaches kore-local only after the flag is turned on.
