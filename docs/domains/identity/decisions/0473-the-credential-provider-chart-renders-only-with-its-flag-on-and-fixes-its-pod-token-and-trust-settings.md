---
status: accepted
summary: The credential provider chart renders nothing unless its flag is on, refuses an empty or plain http value, and sets the pod, token and trust settings in the fixed ways listed here.
date: 2026-12-29
last-verified: 2026-12-29
---

# ADR 0473: The credential provider chart renders only with its flag on, and sets the pod, token and trust settings described here

Source: [feat(identity): the credential provider gets its image and chart, off](https://github.com/corekraft/kore/issues/9533)

## Context

The chart of [the credential provider lives in its own small Kotlin app that identity owns](0336-the-credential-provider-lives-in-its-own-small-kotlin-app-that-identity-owns.md) deploys the provider. It gives the provider the settings that [the credential provider serves FetchSecret over TLS 1.3 only, with client certificates](0380-the-credential-provider-serves-fetchsecret-over-tls-13-only-with-client-certificates-checks-the-spiffe-id-stops-each-fetch-at-3-5-seconds-and-gives-the-caller-no-reason.md) reads at start.

## Decision

1. The chart renders no object unless the flag `credential-provider` is on. The flag is off in every environment.
2. With the flag on, the chart refuses to render when the image digest, the Agent Substrate name, the Grants address, the OpenBao address or the OpenBao CA ConfigMap name is empty. It also refuses a plain http Grants or OpenBao address, and `openbao.allowHttp` outside the local profile.
3. The chart creates a ServiceAccount, a Deployment and a Service, each named `credential-provider` in the namespace `kore-credential-provider`. The Service sends TCP port 8443 to the gRPC port of the container. The Deployment has one replica.
4. The container runs as user 65532 with a read-only root filesystem, no privilege escalation and no capability. No ServiceAccount token is mounted.
5. The OpenBao token is a projected token with the audience `openbao` and a lifetime of 600 seconds. The CA of OpenBao is read from the ConfigMap under the key `ca.crt`.
6. The server certificate and the client trust bundle are projected pod certificates and the cluster trust bundle with the label `podcert.ate.dev/canarying: live`.
7. The chart sets no Grants token file. The worker identity route keeps its own check.
8. The chart sets no client SPIFFE ID, so the provider uses its default.
9. The image is taken from a digest in the values, under the repository `kore/credential-provider`. No publish list names it.
10. The chart names no mesh resource.
11. With `credentialProvider.grantsCaConfigMap` set, the chart mounts the key `ca.crt` of that ConfigMap read-only at `/run/grants.ca` and sets `KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE` to `/run/grants.ca/ca.crt`. The provider then checks the certificate of Grants against that CA only, and keeps the check of the host name. With the value empty, the chart adds no Grants CA file, no mount and no volume.

## Consequences

- A value that point 2 names must be set before the flag can be turned on.
- The chart spec checks each point of this record.
- A change to one of points 3 to 10 needs a new record that replaces this one.
