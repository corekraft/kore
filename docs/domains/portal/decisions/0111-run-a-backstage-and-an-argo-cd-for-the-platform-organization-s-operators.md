---
status: accepted
summary: The platform organization gets its own Backstage and Argo CD for operators in Next: Argo CD syncs service workloads from git by digest while image admission decides what runs, and Backstage reads clusters as the user through OIDC.
date: 2026-11-14
last-verified: 2026-11-14
---

# ADR 0111: Run a Backstage and an Argo CD for the platform organization's operators

Source: [`infra/plans/15-next-horizon.md` § Step 1](../../../../infra/plans/15-next-horizon.md#step-1-accept-the-next-adrs)

Refines: [Run one Backstage and one Argo CD per tenant](0041-backstage-and-argo-cd-per-tenant.md)

## Context

[Run one Backstage and one Argo CD per tenant](0041-backstage-and-argo-cd-per-tenant.md) mixes two horizons. Its
per-tenant Backstage and Argo CD need the tenancy model, so they arrive in Then.
Its platform-organization set needs none: in Next only the platform
organization exists, and operators still need a portal and git delivery
(the [Next Horizon: Services as First-Class Objects Plan](../../../../infra/plans/15-next-horizon.md)). The split lets Next accept
its part without accepting tenant tooling that has no tenant to serve, as was
done for [Run a Keycloak for the platform organization's operators](../../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md) and
[Give the platform organization default dashboards, notify-only alerts and default retention](../../signals-alerts/decisions/0114-give-the-platform-organization-default-dashboards-notify-only-alerts-and-default-retention.md).

## Decision

- **The platform organization gets its own Backstage and Argo CD** for
  operators.
- **Argo CD syncs service workloads from git, by digest.** Image admission
  still decides what runs.
- **Backstage reads clusters as the user** (refined by [Backstage reads the Argo CD view as its own service account, gated by the operators policy](0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md):
  the Argo CD view reads as the Backstage service account). Its Kubernetes plugin uses the
  user's OIDC token ([Run a Keycloak for the platform organization's operators](../../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md)), so
  Kubernetes RBAC applies.
- **Both run like any other service,** with hosts, a claim on the PostgreSQL
  API and telemetry.

[Run one Backstage and one Argo CD per tenant](0041-backstage-and-argo-cd-per-tenant.md) keeps the per-tenant clauses, which stay in Then.

## Consequences

- Next's footprint counts a Backstage and an Argo CD for the platform
  organization.
- Operators get a portal and git delivery before any tenant exists.
- [Run one Backstage and one Argo CD per tenant](0041-backstage-and-argo-cd-per-tenant.md)'s per-tenant design builds on this one rather than replacing it.
- The platform Backstage is a Kore-built image (`images/backstage`: the backend
  with the Keycloak OIDC provider module, the Kubernetes plugin, the catalog
  and a policy that allows only the `platform-operators` group; no guest
  provider is installed), because upstream's image carries no OIDC module and
  cannot take plugins. Release automation builds and signs it by digest with
  the tag's keyless identity and records it in `backstage-image.lock.json`,
  attached to the release like the template lock of
  [Serve static frontends in the cluster as signed images](../../golden-path/decisions/0045-static-frontends-as-signed-images.md) and verified entry by
  entry before upload. It is a separate lock and a step of the existing
  `release` job, so no signing job is added. No chart consumes it yet; the
  chart pin changes after the first tag run records a digest.
