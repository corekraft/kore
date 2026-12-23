# Applications use open standards

Kore runs on its own platform, so this rule applies to each Kore platform component and to each app that Kore hosts. Each one uses open standards. It never depends on one vendor's product.

- Telemetry: the app sends OpenTelemetry data to the environment's collector. It uses no vendor agent and no vendor SDK.
- Cluster: the app uses the Kubernetes API. It uses no feature that only EKS, GKE, AKS, k3d or k3s gives.
- Traffic: the app's chart uses the Gateway API. It names no gateway class and no mesh resource.
- Images: the app ships an OCI image. Any OCI registry can hold it.
- Secrets: the app names a secret store and a key. It never names the backend that holds the value.

Each vendor-specific concept becomes a capability:

1. Kore abstracts the concept into an open, portable interface.
2. A domain owns the interface as a capability in its capabilities list. A product lists the capability.
3. The app uses the capability through a Kore API.
4. Each environment selects the vendor that gives the capability.

An app can use any dependency that has no known vulnerability.

An environment holds each vendor choice. Examples are the cluster, the host, the DNS provider, the certificate issuer, the registry, the secret backend, the storage class and the database composition. An app moves to a different environment with no change to its code or its chart.

Recorded exception:
[A session of the board ends eight hours after the sign-in at Keycloak](../../domains/undercurrent/decisions/0393-a-session-of-the-board-ends-eight-hours-after-the-sign-in-at-keycloak.md).
The board takes status 200 of Keycloak as the end of a sign-in, which OpenID
Connect does not promise.

Part of the [Platform principles](README.md).
