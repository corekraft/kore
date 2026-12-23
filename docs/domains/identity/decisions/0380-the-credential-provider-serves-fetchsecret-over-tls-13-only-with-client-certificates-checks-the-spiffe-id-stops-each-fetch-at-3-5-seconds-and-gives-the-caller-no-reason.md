---
status: accepted
summary: The credential provider serves FetchSecret over TLS 1.3 only, requires a client certificate that names the client SPIFFE ID, stops each fetch at 3.5 seconds, and gives the caller a status with no reason.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0380: The credential provider serves FetchSecret over TLS 1.3 only, requires a client certificate that names the client SPIFFE ID, stops each fetch at 3.5 seconds, and gives the caller no reason

Source: [feat(identity): the credential provider serves FetchSecret over mutual TLS, off by default](https://github.com/corekraft/kore/pull/8509)

## Context

The credential provider serves one call, FetchSecret, to the egress gateway of [Agent Substrate](https://github.com/agent-substrate/substrate). The record that places the provider in its own app is [The credential provider lives in its own small Kotlin app that Identity owns](./0336-the-credential-provider-lives-in-its-own-small-kotlin-app-that-identity-owns.md). This record refines it for the transport, the caller check, the time limit and the errors.

## Decision

1. The server accepts TLS 1.3 only. It requires a client certificate, and it refuses a client that offers any other protocol.
2. A client certificate must hold a URI name equal to the client SPIFFE ID in the setting `KORE_CREDENTIAL_PROVIDER_CLIENT_SPIFFE_ID`. The server refuses a client without that name before any fetch. The refusal line names that setting.
3. Each fetch has a limit of 3.5 seconds. When the limit passes, the server cancels the Grants or OpenBao call in progress. It asks no later port. It answers the caller UNAVAILABLE.
4. The caller gets no reason. The server answers a refused fetch with PERMISSION_DENIED and a fixed text that holds no reason. The server answers a provider fault or a fetch past its limit with UNAVAILABLE and no text. The reason goes only to the decision log, which holds no secret value and no token.
5. A key type other than EC or RSA refuses the start.

## Named exception

The provider writes no line of its own for two refusals. The first is a client that offers TLS 1.2 or an older version. The second is a client that presents no client certificate. Both clients are still refused. Only the provider's line that names the cause is missing. A certificate that the client CA refuses does get a line of the provider's own.

The reason is that the one intended client, the egress gateway of [Agent Substrate](https://github.com/agent-substrate/substrate), dials with TLS 1.3 as its minimum version. The provider is off by default. The advisor accepted this exception in [the advisor's decision on logging](https://github.com/corekraft/kore/issues/8390#issuecomment-8002186739), as [Fail closed](https://github.com/corekraft/kore/blob/main/docs/principles/platform/fail-closed.md) asks.

This record does not say that nothing logs these two refusals. Whether gRPC or Netty writes a line for them was not checked. The team reviews this exception again when a second client connects, or when an operator cannot find the cause of a failed connection.

## Consequences

- The provider refuses a client that offers TLS 1.2 or a lower version.
- A caller cannot tell from the status alone why a fetch failed. The operator reads the decision log.
- A new port or a slower store must answer within the 3.5 seconds, or the fetch fails.

## Reason

The egress gateway attests each caller with its SPIFFE ID, so the provider checks that ID on the certificate before it reads Grants or OpenBao. A fixed time limit keeps a stalled port from holding a worker's request. A status with no reason keeps internal detail away from the caller, and the log keeps it for the operator.

The egress gateway of [Agent Substrate](https://github.com/agent-substrate/substrate) is the only intended client of the provider. It dials the provider with TLS 1.3 as the minimum version. Its client code, in [internal/ateapiauth/client.go at commit 16a64bfc](https://github.com/agent-substrate/substrate/blob/16a64bfc/internal/ateapiauth/client.go), shows this. So a refusal of TLS 1.2 and older versions blocks no intended client.

The advisor decided to keep TLS 1.3 only. The decision is [the advisor's decision on TLS 1.3 only](https://github.com/corekraft/kore/issues/8390#issuecomment-8000190613).
