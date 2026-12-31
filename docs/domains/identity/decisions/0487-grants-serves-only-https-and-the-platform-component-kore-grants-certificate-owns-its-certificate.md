---
status: accepted
summary: Grants serves only HTTPS, and the platform component kore-grants-certificate owns the Certificate for Secret grants-tls behind the flag grants-service.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0487: Grants serves only HTTPS and the platform component kore-grants-certificate owns its Certificate

## Context

The chart of Grants in `apps/grants/charts/workload` served plain HTTP unless `tls.issuer` was set, and it rendered the Certificate of the service itself. [The service serves HTTPS on its own port with a certificate that the platform issuer signs](../../agent-runtime/decisions/0412-the-service-serves-https-on-its-own-port-with-a-certificate-that-the-platform-issuer-signs.md) serves the agent-runtime service only HTTPS and gives the Certificate to a platform component. [The certificate of the agent-runtime service is a platform component of its own](../../agent-runtime/decisions/0413-the-certificate-of-the-agent-runtime-service-is-a-platform-component-of-its-own.md) holds that component. This record makes the same split for Grants and refines the first record for Grants.

## Decision

1. Grants serves only HTTPS. The app chart has no `tls` value and no plain HTTP branch. It mounts the Secret `grants-tls` read only through a volume that is not optional, sets the Spring TLS bundle variables, probes HTTPS and sends Service port 443 to the container port. It renders no cert-manager object.
2. The platform component `kore-grants-certificate` owns the Certificate. It is the local chart `infra/charts/grants-certificate`, gated by the flag `grants-service`, after `kore-local-tls`, with readiness `certificate/grants-tls`.
3. With the flag on, the component renders one Certificate named `grants-tls` in namespace `grants`. It writes the Secret `grants-tls` for 24 hours, renews 8 hours before the end, makes an ECDSA key of 256 bits with rotation on each renewal, and names the Service `grants` in the DNS names `grants.grants.svc` and `grants.grants.svc.cluster.local`. The issuer defaults to `kore-local-ca`, and an empty issuer refuses the render.
4. With the flag off, the component renders no Certificate and no other object. Each environment renders as main does.
5. The platform creates the namespace before the Certificate: `helmUpgradeArgs` passes `--create-namespace`, and `enrollNamespace` labels the namespace before the application.

## Reasons

- The app chart stays free of cert-manager objects and uses TLS files that the platform provides.
- The flag keeps the Certificate off until the service is on in an environment.
- The default issuer follows `kore-local-tls`. An environment can set another one through `componentValues`.

## Consequences

- The Grants pod waits for the Secret `grants-tls` before it starts, and a caller must speak HTTPS to the Service `grants`.
- An environment with `grants-service` off renders as main does and gets no Certificate.
- Removing the service keeps the Secret `grants-tls`. A delete of the Secret needs its own approval.
