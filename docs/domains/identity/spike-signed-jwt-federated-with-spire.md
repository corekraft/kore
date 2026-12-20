---
status: active
summary: Keycloak 26.8.2 issues a token to a client that authenticates with a SPIRE JWT-SVID through a generic OIDC identity provider and the stable authenticator Signed JWT - Federated, so the preview feature spiffe is not needed. The SPIRE entry must set jti.
last-verified: 2026-12-20
---

# Spike: Signed JWT - Federated trusts SPIRE through a generic OIDC identity provider

## Question

Can the stable client authenticator Signed JWT - Federated of Keycloak 26.8.2 trust SPIRE through a generic OIDC identity provider? If yes, the preview feature `spiffe` is not needed.

The answer feeds [Decision: Product: identity. Should the platform run SPIRE for callers outside the cluster, use the Keycloak preview feature `spiffe`, and retire their client secrets?](https://github.com/corekraft/kore/issues/7872). The issue [spike(identity): the live run of Signed JWT - Federated with SPIRE through a generic OIDC identity provider](https://github.com/corekraft/kore/issues/7879) asks for the live run.

## Answer

Answer: yes

Keycloak issued an access token to a test client. The client authenticated with a JWT-SVID from SPIRE. The identity provider was a generic OIDC identity provider. The feature `SPIFFE` was off. The feature `CLIENT_AUTH_FEDERATED` was on by default.

The SPIRE entry must set `jti`. Keycloak refuses an assertion without a `jti` claim.

## Consequence for the platform

- The path needs no preview feature. The owner decides whether the platform uses this path. This spike does not decide it.
- Register each SPIRE workload with the flag `-jwtSVIDIncludeJTI`.
- Set the JWT-SVID lifetime to 300 seconds. Keycloak caps the usable window at 300 seconds from `iat`.
- Register each entry before the first fetch. The SPIRE agent kept serving a cached JWT-SVID after its entry changed.
- Serve the discovery document and the JWKS over TLS in production. This run served HTTP on a private Docker network.

## Sources

Keycloak 26.8.2, at tag `26.8.2`:

- [Feature registry](https://github.com/keycloak/keycloak/blob/26.8.2/common/src/main/java/org/keycloak/common/Profile.java): `CLIENT_AUTH_FEDERATED` is `DEFAULT`, and `SPIFFE` is `PREVIEW`.
- [Federated JWT client authenticator](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/authentication/authenticators/client/FederatedJWTClientAuthenticator.java): it finds the identity provider from `jwt.credential.issuer`, and it reads the subject from `jwt.credential.sub`.
- [Federated JWT validator](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/authentication/authenticators/client/FederatedJWTClientValidator.java): it sets the maximum expiry to 300 seconds, and the realm issuer is the expected audience.
- [Abstract JWT client validator](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/authentication/authenticators/client/AbstractJWTClientValidator.java): it checks the audience, the issuer and the subject.
- [Abstract base JWT validator](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/authentication/authenticators/client/AbstractBaseJWTValidator.java): it requires `exp` and `jti`, runs the reuse check, and closes the window at `iat` plus the maximum expiry.
- [OIDC identity provider](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/broker/oidc/OIDCIdentityProvider.java): `verifyClientAssertion` reads `supportsClientAssertions` and the maximum expiry.
- [OIDC identity provider config](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/broker/oidc/OIDCIdentityProviderConfig.java): the configuration keys that the run sets.

SPIRE, at tag `v1.16.1`, and SPIFFE:

- [SPIRE OIDC discovery provider README](https://github.com/spiffe/spire/blob/v1.16.1/support/oidc-discovery-provider/README.md): the keys `domains`, `insecure_addr`, `allow_insecure_scheme`, `jwt_issuer` and `workload_api`.
- [SPIRE agent documentation](https://github.com/spiffe/spire/blob/v1.16.1/doc/spire_agent.md): the JWT-SVID cache settings.
- [SPIRE server documentation](https://github.com/spiffe/spire/blob/v1.16.1/doc/spire_server.md): `jwt_issuer` and the trust domain.
- [JWT-SVID standard](https://github.com/spiffe/spiffe/blob/main/standards/JWT-SVID.md): it requires `exp` and `aud`. It does not require `jti`. This link points to the main branch, not a tag.
- The help output of the pinned images, from `spire-server entry create -help`, `spire-agent run -help` and `oidc-discovery-provider -help`: the flags `-jwtSVIDIncludeJTI`, `-jwtSVIDTTL` and `-joinTokenFile`.

Earlier spikes in this folder: [Spike: ServiceAccount token client assertion in the identity provider](spike-service-account-client-assertion.md).

## Pinned images

| Component | Image | Digest |
|---|---|---|
| Keycloak 26.8.2 | `quay.io/keycloak/keycloak` | `sha256:c68e286cacd87b942ac1939a0a1481461109d6acd3a57dc496969a319a76bbf0` |
| SPIRE server 1.16.1 | `ghcr.io/spiffe/spire-server` | `sha256:8b10b89e4bde50ffb6ea9c0881e0a9de43d44cbfab597ef438c864801a2bafff` |
| SPIRE agent 1.16.1 | `ghcr.io/spiffe/spire-agent` | `sha256:9b3cc5ecf69dfb4ae942a5910614600d5ec6aff4a86e1eb71662949bf9a80c7a` |
| SPIRE OIDC discovery provider 1.16.1 | `ghcr.io/spiffe/oidc-discovery-provider` | `sha256:f6b24f35f90f64cb2062e3f3f232f7a6cae0b49161c71740f3171a9636c830ff` |

Notes on the pins:

- The Keycloak digest comes from `infra/catalog/approved-images.yaml`. The tag `26.8.2` now resolves to `sha256:8671e6d0c04be1cbad611282a4f01180c548af08a2b028686b00245e90c24406`. The tag moved after the catalog recorded its digest. The run used the catalog digest.
- The SPIRE images are not in the approved image catalog. This spike pins them here only.
- `cosign verify` found no signature on the three SPIRE digests. The run did not check their provenance further.

## Steps

1. Check the host. It had 32 GB available.
   Check [spike(agent-runtime): answer the seven questions of the spike on standalone k3s on kore-agent-runner](https://github.com/corekraft/kore/issues/7335). It had no comment that starts with `Start:`.
2. Create a private Docker network named `spike7879-net`. Publish one port only: Keycloak on `127.0.0.1:18080`.
3. Generate the Keycloak admin password and a SPIRE join token. Keep both in a folder with mode 0700.
4. Start the SPIRE server with the in-memory key manager and the join token attestor.
5. Start the SPIRE agent with `-joinTokenFile`. Node attestation succeeds.
6. Register the discovery provider and the test workload under the agent.
7. Start the OIDC discovery provider in the agent's process namespace. It serves the discovery document and the JWKS on port 8008, inside the network.
8. Start Keycloak 26.8.2 with `start-dev`. Pass the admin password from the 0700 folder.
9. Create the realm, the identity provider and the client through the admin REST API.
10. Fetch a JWT-SVID from the agent. Send it as the client assertion in a client credentials request.
11. Repeat step 10 with one setting changed each time. Settings: no `jti`, `jti`, replay, another audience, and a 600-second lifetime.
12. Delete the client and the identity provider. Remove the containers and the network. Delete the 0700 folder.

### Registration details

Two details from the run matter for the platform:

- The unix workload attestor did not report the executable path. The default settings of the agent do not report it. The run therefore registered each entry by user ID.
- The SPIRE agent cached each JWT-SVID per audience. See Findings.

## Settings

### SPIRE server

```
server {
    bind_address = "0.0.0.0"
    bind_port = "8081"
    trust_domain = "spike7879.test"
    data_dir = "/run/spire/data"
    log_level = "DEBUG"
    jwt_issuer = "http://spire-oidc:8008"
    socket_path = "/tmp/spire-server/private/api.sock"
}

plugins {
    DataStore "sql" {
        plugin_data {
            database_type = "sqlite3"
            connection_string = "/run/spire/data/datastore.sqlite3"
        }
    }
    KeyManager "memory" {
        plugin_data {}
    }
    NodeAttestor "join_token" {
        plugin_data {}
    }
}
```

The server ran as user 0 in its container. Its data lived in a tmpfs mount.

### SPIRE agent

```
agent {
    data_dir = "/run/spire/agent-data"
    log_level = "DEBUG"
    server_address = "spire-server"
    server_port = "8081"
    socket_path = "/run/spire/sockets/agent.sock"
    trust_domain = "spike7879.test"
    insecure_bootstrap = true
}

plugins {
    NodeAttestor "join_token" {
        plugin_data {}
    }
    KeyManager "memory" {
        plugin_data {}
    }
    WorkloadAttestor "unix" {
        plugin_data {}
    }
}
```

`insecure_bootstrap` skips the server certificate check on the first connection. Use it for a spike only.

The agent node ID has the form `spiffe://spike7879.test/spire/agent/join_token/<join token>`. The run did not record the token part.

### SPIRE entries

```
spire-server entry create -parentID <agent ID> -spiffeID spiffe://spike7879.test/oidc -selector unix:uid:1000 -x509SVIDTTL 3600
spire-server entry create -parentID <agent ID> -spiffeID spiffe://spike7879.test/workload/test -selector unix:uid:0 -jwtSVIDTTL 300 -x509SVIDTTL 3600 -jwtSVIDIncludeJTI
```

### OIDC discovery provider

```
log_level = "debug"
domains = ["spire-oidc"]
insecure_addr = ":8008"
allow_insecure_scheme = true
jwt_issuer = "http://spire-oidc:8008"

workload_api {
    socket_path = "/run/spire/sockets/agent.sock"
    trust_domain = "spike7879.test"
}
```

The provider shared the process namespace of the agent container. The discovery document gave `issuer` as `http://spire-oidc:8008` and `jwks_uri` as `http://spire-oidc:8008/keys`. The JWKS held one EC key.

### Keycloak

- Image: `quay.io/keycloak/keycloak@sha256:c68e286cacd87b942ac1939a0a1481461109d6acd3a57dc496969a319a76bbf0`, started with `start-dev`.
- Port: `127.0.0.1:18080` to 8080. The run published no other port.
- Admin: bootstrap through the environment. The user was `spike-admin`. The run generated the password. This report does not record it.
- Features: the default set. `CLIENT_AUTH_FEDERATED` is `DEFAULT` and enabled. `SPIFFE` is `PREVIEW` and disabled.
- Realm: `spike7879`.
- Identity provider `spire`, provider type `oidc`:
  - `issuer` = `http://spire-oidc:8008`
  - `jwksUrl` = `http://spire-oidc:8008/keys`
  - `useJwksUrl` = `true`
  - `validateSignature` = `true`
  - `supportsClientAssertions` = `true`
  - `supportsClientAssertionReuse` = `false`
  - `allowClientIdAsAudience` = `false`
  - `clientId`, `authorizationUrl`, `tokenUrl` and `clientAuthMethod` = placeholders. The flow does not use them. The run did not test without them.
- Client `spike7879-workload`:
  - `publicClient` = `false`, `serviceAccountsEnabled` = `true`, `standardFlowEnabled` = `false`, `directAccessGrantsEnabled` = `false`
  - `clientAuthenticatorType` = `federated-jwt`. This value selects Signed JWT - Federated.
  - `jwt.credential.issuer` = `spire`
  - `jwt.credential.sub` = `spiffe://spike7879.test/workload/test`
  - No client secret.

The token request sends these parameters:

```
grant_type=client_credentials
client_id=spike7879-workload
client_assertion_type=urn:ietf:params:oauth:client-assertion-type:jwt-bearer
client_assertion=<JWT-SVID>
```

## Results

| Run | SPIRE entry | JWT-SVID audience | What the assertion carried | Keycloak result |
|---|---|---|---|---|
| S1 | lifetime 300, no `jti` | realm | no `jti`, lifetime 300 | refused: `Token jti claim is required` |
| S2 | lifetime 300, `jti` set | realm | no `jti`, a cached token from S1 | refused: `Token jti claim is required` |
| S3 | lifetime 300, `jti` set | realm | `jti` present, lifetime 300 | issued: Bearer, `expires_in` 300 |
| S4 | as S3 | realm | the S3 assertion sent again | refused: `Token reuse detected` |
| S5 | as S3 | another realm | `jti` present, lifetime 300 | refused: `Invalid token audience` |
| S6 | lifetime 600, `jti` set | realm | a cached token from S3, lifetime 300 | refused: `Token reuse detected` |
| S7 | lifetime 600, `jti` set | realm | `jti` present, lifetime 600 | issued: Bearer, `expires_in` 300 |

The feature check gave these values:

- `CLIENT_AUTH_FEDERATED`: type `DEFAULT`, enabled.
- `SPIFFE`: type `PREVIEW`, disabled.

## Findings

- Keycloak requires `jti`. The SPIRE default JWT-SVID has no `jti`. The entry flag `-jwtSVIDIncludeJTI` adds one. The JWT-SVID standard does not require `jti`, so Keycloak asks for more than the standard does.
- Keycloak refuses a replay. The check stores the `jti` in its single-use cache for the token lifetime.
- Keycloak checks the audience. The audience must equal the realm issuer that Keycloak derives from the request. The issuer in this run was `http://127.0.0.1:18080/realms/spike7879`.
- Keycloak caps the lifetime. Keycloak issued a token for a 600-second assertion. Keycloak reported `expires_in` 300. The source closes the window at `iat` plus 300 seconds. The run did not test a use after that window.
- The SPIRE agent cached JWT-SVIDs per audience. After an entry changed, the agent served the cached token. The new `jti` setting and the new lifetime took effect only after the cached token expired, about five minutes later. The help text for `-jwtSVIDIncludeJTI` says the flag bypasses the agent cache. The run did not confirm that.
- The discovery provider needed the agent socket to be readable by its user. The run set the socket folder to mode 0755. This detail belongs to the container layout of this run.

## Limits

- Keycloak ran in development mode with its file database inside the container. This is not a production setup.
- The run used HTTP on a private network. Production needs TLS on the discovery provider. The provider README allows HTTP only on a trusted network path.
- The trust domain `spike7879.test` is a test name. The platform trust domain is an open owner item in [Decision: Product: identity. Should the platform run SPIRE for callers outside the cluster, use the Keycloak preview feature `spiffe`, and retire their client secrets?](https://github.com/corekraft/kore/issues/7872).
- The run loaded no session mapper provider jar. The question concerns the stock authenticator.
- The run used one host, one workload and one client.

## Cleanup

The run deleted these items at the end:

- The client `spike7879-workload`. The admin API answered HTTP 204.
- The identity provider `spire`. The admin API answered HTTP 204.
- The containers `spike7879-keycloak`, `spike7879-spire-oidc`, `spike7879-spire-agent` and `spike7879-spire-server`. The command `docker rm -f -v` removed them and their anonymous volumes.
- The network `spike7879-net`.
- The 0700 folder that held the Keycloak admin password, the SPIRE join token and the JWT-SVIDs.

The run kept only its results files. These hold the claim names, the verdicts and the error texts. They hold no token and no password.
