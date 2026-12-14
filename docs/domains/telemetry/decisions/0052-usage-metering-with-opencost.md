---
status: proposed
summary: Usage is metered per organization for visibility, with OpenCost allocating compute and storage by namespace labels plus data claims and telemetry volume, rolled up the organization tree into the business view; enforcement stays with quotas, and there is no billing.
date: 2026-11-09
last-verified: 2026-11-09
---

# ADR 0052: Meter usage per organization with OpenCost, for visibility

Source: [kore-vision `docs/vision.md` § The Portal: Backstage and Argo CD Out of the Box](https://github.com/corekraft/kore-vision/blob/main/docs/vision.md#the-portal-backstage-and-argo-cd-out-of-the-box)

## Context

Organization administrators want to see what their services use and cost.
Quotas already bound what an organization can consume
([Isolate tenants by namespace in one shared cluster](../../suborgs/decisions/0037-tenant-isolation-by-namespace.md),
[Tier data services between per-claim instances, shared stores, and dedicated tenant stores](../../data-services/decisions/0048-data-service-tenancy-tiers.md)). Kore must not reimplement
cost allocation that an upstream tool already does.

## Decision

- **OpenCost allocates compute and storage** by the tenant and organization
  namespace labels ([Cap organization depth at four and label namespaces by tenant and organization](../../suborgs/decisions/0038-organization-hierarchy-depth-and-labels.md)).
- **Metered per organization:** CPU and memory requests, persistent storage,
  data claims by type and tier, and telemetry ingestion.
- **Rolled up the tree.** Each organization sees its own usage and its
  descendants', in the Backstage business view.
- **Visibility only.** Enforcement stays with quotas; there is no billing or
  charging.

## Consequences

- OpenCost enters the catalog as an observability release with its own
  readiness checks.
- Cost figures use the environment's pricing; local figures are relative, not
  money.
- Billing, if it is ever needed, gets its own ADR.
