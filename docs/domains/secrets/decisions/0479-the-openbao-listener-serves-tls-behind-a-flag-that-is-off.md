---
status: proposed
summary: With the flag openbao-listener-tls on, the OpenBao listener serves TLS with a certificate from the cluster CA; the flag stays off in every overlay and is not applicable to nonprod and prod.
date: 2026-12-30
last-verified: 2026-12-30
---

# ADR 0479: The OpenBao listener serves TLS behind a flag that is off

Tracked in [OpenBao listener speaks TLS, behind a flag that is off](https://github.com/corekraft/kore/issues/9460). The change is in [feat(secrets): the OpenBao listener gets TLS behind a flag that is off](https://github.com/corekraft/kore/pull/9802).

## Context

The OpenBao listener runs in the `openbao` namespace on the vps overlay. Its plain listener sets `tls_disable`, and the chart sets `global.tlsDisable` to true in the common values. The readiness probe in the pod calls `bao` against the listener.

The flag `openbao-listener-tls` selects the TLS listener. The vps TLS layer is the only overlay layer that carries it.

## Decision

- **What.** With the flag `openbao-listener-tls` on, the OpenBao listener serves TLS. The listener uses the certificate `openbao-listener-tls`, which the chart `openbao-listener-certificate` issues from the cluster CA.
- **Readiness.** The vps TLS layer sets `global.tlsDisable` to false, so the readiness probe speaks TLS. The certificate covers the IP address 127.0.0.1, so the `bao` command in the pod verifies it with `BAO_CACERT`.
- **Flag state.** The flag stays off in every overlay. It is not applicable to `local`, `managed-example`, `nonprod` and `prod`, because only the vps overlay carries the TLS layer.
- **Dependency.** `openbao` depends on the listener certificate `kore-openbao-listener-certificate` only while the listener flag `openbao-listener-tls` is on, through `withOpenbaoListenerAfterConfig`.

## Reason

The engine refuses an enabled component that depends on a component gated off by another flag. `openbao` takes the dependency only while the listener flag is on.

The readiness probe must probe a TLS listener over TLS. A readiness probe that speaks plain HTTP to a TLS listener never passes. The IP address 127.0.0.1 lets the probe inside the pod verify the certificate, so the probe does not skip verification. The flag keeps the TLS listener out of every running environment until its live proof exists.

## Consequences

- Turning the flag on changes the listener of vps, which is a live change. It goes through the normal gates, and this change turns on no flag.
- `nonprod` and `prod` need their own TLS layer before the flag can apply there. Until then, the flag is not applicable there.
