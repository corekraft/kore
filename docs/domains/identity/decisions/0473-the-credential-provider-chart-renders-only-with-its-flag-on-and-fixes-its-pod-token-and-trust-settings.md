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
2. With the flag on, the chart refuses to render when a required value is empty. The required values are the image digest, the Agent Substrate name and the Grants address. They also include the OpenBao address and the OpenBao CA ConfigMap name. The chart also refuses a plain http Grants or OpenBao address, and `openbao.allowHttp` outside the local profile.
3. The chart creates a ServiceAccount, a Deployment and a Service, each named `credential-provider` in the namespace `kore-credential-provider`. The Service sends TCP port 8443 to the gRPC port of the container. The Deployment has one replica.
4. The container runs as user 65532 with a read-only root filesystem, no privilege escalation and no capability. The chart mounts no ServiceAccount token.
5. The chart projects the OpenBao token with the audience `openbao` and a lifetime of 600 seconds. The chart reads the CA of OpenBao from the ConfigMap under the key `ca.crt`.
6. The chart uses projected pod certificates and the cluster trust bundle for the server certificate and the client trust bundle. The values `credentialProvider.serviceDnsSigner`, `credentialProvider.podIdentitySigner` and `credentialProvider.trustBundleLabelSelector` give the two signer names and the trust bundle label selector. Their defaults name the Agent Substrate signers `servicedns.podcert.ate.dev/identity` and `podidentity.podcert.ate.dev/identity`, and the label `podcert.ate.dev/canarying: live`.
7. The chart sets no Grants token file. The worker identity route keeps its own check.
8. The chart sets no client SPIFFE ID, so the provider uses its default.
9. The chart takes the image from a digest in the values, under the repository `kore/credential-provider`. No publish list names it.
10. The chart names no mesh resource.

## Reasons

- One replica proves the path. The provider keeps no state, so a second replica adds no proof and one more pod to watch.
- The OpenBao token has a 600 second life. A short life limits the time that a stolen token works. The kubelet rotates the projected token.
- The chart sets no Grants token file. The worker identity route of Grants keeps its own check, so the provider needs no second token yet.
- The chart sets no client SPIFFE ID. The provider default names the egress gateway of Agent Substrate, the one client that may call it. A chart value would only repeat that default.
- The chart pins the image by digest. A digest names one exact image, so a tag cannot change the code that runs. No publish list names the image while the flag is off.
- The chart names no mesh resource. The provider checks the client certificate itself. The NetworkPolicy of Agent Substrate lets the egress gateway reach the provider. No network policy in this chart stops another pod, and the provider checks the client certificate and the SPIFFE ID, so it refuses other callers.
- The chart refuses a plain http Grants or OpenBao address. Plain http would put a token on the network without encryption. Only the local profile may allow plain http to OpenBao, for the local proof.
- The trust bundle label selects the live bundle. The signer names and the label selector come from values, because the certificate issuer is an environment choice in [Keep provider specifics in environment overlays](../../../decisions/0012-environment-overlays-hold-provider-specifics.md).

## Consequences

- The operator sets each value that point 2 names before the flag goes on.
- The chart spec checks each point of this record.
- A change to one of points 3 to 10 needs a new record that replaces this one.
