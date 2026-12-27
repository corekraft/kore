---
status: active
summary: Keycloak 26.8.2 supports a client assertion made from a Kubernetes ServiceAccount token as a stable feature, enabled by default, so Step 2 needs no preview flag.
last-verified: 2026-12-19
---

# Spike: ServiceAccount token client assertion in the identity provider

## Question

Does the identity provider of the platform support a client assertion made from a Kubernetes ServiceAccount token as a stable feature?

The platform runs Keycloak. The version is `keycloak-operator` 26.8.2, set in `infra/catalog/versions.yaml`.

## Sources

- [Keycloak 26.8.2 release on GitHub](https://github.com/keycloak/keycloak/releases/tag/26.8.2): the resolved issues and security fixes of the release.
- [Feature registry at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/common/src/main/java/org/keycloak/common/Profile.java): the status of each feature, and what each status means.
- [Federated client authenticator at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/authentication/authenticators/client/FederatedJWTClientAuthenticator.java): the authenticator ID and its client attributes.
- [Federated token validator at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/authentication/authenticators/client/FederatedJWTClientValidator.java): the audience, the clock skew and the reuse rule.
- [Kubernetes identity provider at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/broker/kubernetes/KubernetesIdentityProvider.java): the signature check, the issuer check and the key loading.
- [Kubernetes identity provider factory at tag 26.8.2](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/broker/kubernetes/KubernetesIdentityProviderFactory.java): the feature that gates the provider.
- [Enabling and disabling features](https://www.keycloak.org/server/features): the features that are on by default.
- [Keycloak server admin guide, latest published](https://www.keycloak.org/docs/latest/server_admin/index.html): the sections "Kubernetes identity providers" and "Signed JWT issued by an Identity Provider".
- [Kubernetes service account admin guide](https://kubernetes.io/docs/reference/access-authn-authz/service-accounts-admin/): the token format and the issuer claim.
- [Configure service accounts for Pods](https://kubernetes.io/docs/tasks/configure-pod-container/configure-service-account/): the API server flags for the issuer, and the projected token.

## Findings

Authenticator and client attributes:

- The admin console name is "Signed JWT - Federated". The internal ID is `federated-jwt`. A client selects it in its Credentials tab.
- `jwt.credential.issuer` (label "Identity provider") is the alias of an identity provider in the realm. For this case it is the alias of the Kubernetes identity provider.
- `jwt.credential.sub` (label "Federated subject") is the subject that the token carries. It is usually `system:serviceaccount:<namespace>:<serviceaccount>`.

Identity provider:

- The provider type is Kubernetes. The internal ID is `kubernetes`.
- The Kubernetes Issuer URL is optional. It must equal the `iss` claim of the token. The latest guide gives `https://kubernetes.default.svc.cluster.local` as the default. The Kubernetes page gives `https://kubernetes.default.svc` in its example. The two differ, so read the value from a real token.
- The issuer discovery URL is optional. When you set it, Keycloak reads the discovery document there and saves the issuer and the JWKS URL.
- Without a discovery URL, Keycloak reads `<issuer>/.well-known/openid-configuration` for the keys. For the in-cluster endpoint, Keycloak sends its own pod's ServiceAccount token.

What the Kubernetes API server must publish:

- The issuer. Tokens carry it in `iss`. The API server sets it with the `--service-account-issuer` flag.
- The JWKS, which holds the public keys that check the token signature. Keycloak reads the JWKS URL from the discovery document. The Kubernetes pages read name this discovery information and the keys endpoint, but they do not give the path.

Pod token:

- The token comes from a projected `serviceAccountToken` volume. Its audience is the realm issuer, `https://<host>/realms/<realm>`. This is the audience that Keycloak expects by default.
- The lifetime is at most 3600 seconds. Keycloak sets this maximum for the Kubernetes provider.
- The same Kubernetes token works for many requests, and Keycloak allows that reuse for this provider. The guide advises a short lifetime.
- Each client needs its own ServiceAccount. Kubernetes sets the subject from the namespace and the ServiceAccount name, so clients that share a ServiceAccount share a subject. Each identity provider needs its own issuer. The guide advises against the default ServiceAccount.

Status in 26.8.2:

- `client-auth-federated:v1`, the authenticator feature, has the type `DEFAULT`. The registry defines that type as "Fully supported and enabled by default."
- `kubernetes-service-accounts:v1`, the identity provider feature, has the same type. It depends on `client-auth-federated`.
- The features page lists both under the supported features that are on by default.
- The 26.8.2 release lists its fixes. None names the federated authenticator or the Kubernetes provider.
- Three fixes name SAML assertions. They do not concern client assertions:
  - [SAML adapter accepts assertions from the wrong configured issuer](https://github.com/keycloak/keycloak/issues/54703)
  - [Keycloak SAML Broker Accepts Holder-of-Key Assertions Without Proof of Key Possession](https://github.com/keycloak/keycloak/issues/54711)
  - [Keycloak SAML Identity Broker Ignores ProxyRestriction, Allowing Forbidden Downstream Assertion Issuance](https://github.com/keycloak/keycloak/issues/54712)
- The latest guide still says a new realm needs "the preview feature client-auth-federated enabled". The source of 26.8.2 shows that the feature is no longer preview. The source is the authority for this answer.
- The guide says that an existing realm needs the Signed JWT - Federated step added to its client authentication flow by hand. I did not check this against a running realm, because the spike runs no cluster.
- I found no documentation page for 26.8.2 alone. The docs read are the latest published pages. The status comes from the 26.8.2 source tag.

## Answer

Answer: stable

## Consequence for Step 2

- Build on the stable path. Step 2 needs no preview flag. Do not disable `client-auth-federated` or `kubernetes-service-accounts`.
- Keep Keycloak at 26.8.2 in `infra/catalog/versions.yaml`. If the pin moves, read the feature registry of the new version again before Step 2 relies on the answer.
- Set the Kubernetes Issuer URL from the `iss` claim of a real token from the target cluster. Do not copy a default.
- Make the API server publish an issuer and a JWKS that Keycloak can reach. Check that the JWKS URL in the discovery document is reachable from Keycloak's network.
- Check that Keycloak's own ServiceAccount can read the in-cluster discovery endpoint. The guide says Keycloak uses its pod token for that read.
- For each client, use one ServiceAccount. Set the client authenticator to Signed JWT - Federated. Set `jwt.credential.issuer` to the alias of the Kubernetes identity provider. Set `jwt.credential.sub` to `system:serviceaccount:<namespace>:<serviceaccount>`.
- Project the pod token with the audience `https://<host>/realms/<realm>`, and a lifetime of at most 3600 seconds.
- For each existing realm, add the Signed JWT - Federated step to the client authentication flow as an alternative step. If the client uses a built-in flow, which cannot change, duplicate the client first.
