---
summary: A per-suborg-namespace Istio default-deny with explicit allows, behind its own off flag, as "Isolate tenants by namespace in one shared cluster"'s second isolation layer (#2944)
hypothesis: A mesh default-deny in each suborg namespace refuses cross-suborg and plaintext inbound traffic that the NetworkPolicy alone would let through if it is missing or not enforced under ambient
expected-outcome: With the flag on and the suborg NetworkPolicy removed, a pod in one suborg cannot reach another suborg's ungranted service, plaintext inbound is refused, and gateway, DNS, probes, telemetry and grants still pass
measurement: A live negative test on vps after #1238 and #1559 record their outcomes, recorded as this idea's outcome
safety-pattern: feature-flagged
date: 2026-12-02
issue: 2944
---

# Idea 0107: Suborg namespaces get a mesh default-deny beside their NetworkPolicy

The suborg NetworkPolicy (#1552) is the only isolation layer composed for a suborg namespace today. A mesh AuthorizationPolicy exists only for a service with a grant. No STRICT PeerAuthentication is rendered for suborg namespaces, and #1238 has not shown that NetworkPolicy is enforced for ambient traffic. [Isolate tenants by namespace in one shared cluster](../domains/suborgs/decisions/0037-tenant-isolation-by-namespace.md) (accepted) names both layers. The suborgs charter says the mesh deny is not offered, and no ADR records that change.

Before the build:

- Decide which stands, [Isolate tenants by namespace in one shared cluster](../domains/suborgs/decisions/0037-tenant-isolation-by-namespace.md)'s mesh layer or the charter's refusal. The answer is either an ADR refinement or a charter edit.
- Decide how Prometheus scrapes suborg pods once a deny is on (see #2509).
- Check the probe, DNS and ztunnel behaviour against the pinned Istio version.

Order: #2509, then #1238 and #1559 record their outcomes, then a contract request to Suborg tenancy, then the deny and its allows in one change behind an off flag, then the live negative test.
