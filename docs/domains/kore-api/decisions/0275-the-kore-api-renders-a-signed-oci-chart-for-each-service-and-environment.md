---
status: superseded
superseded-by: docs/domains/kore-api/decisions/0280-each-app-version-has-one-signed-release-for-all-environments-and-each-environment-adds-only-its-values.md
summary: The Kore API renders one Helm chart per service and environment, signs it with cosign, pushes it to the Kore registry, and Argo CD syncs it by digest.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0275: The Kore API renders a signed OCI chart for each service and environment

Superseded by: [Each app version has one signed release for all environments, and each environment adds only its values](0280-each-app-version-has-one-signed-release-for-all-environments-and-each-environment-adds-only-its-values.md)

Source: [`infra/plans/18-product-lanes.md` § Domain products](../../../../infra/plans/18-product-lanes.md#domain-products)

Refines: [Deliver platform configuration through the platform Argo CD](../../portal/decisions/0043-platform-configuration-through-argo-cd.md)

## Context

[Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190) sets the direction. For each accepted change, the Kore API renders the objects of one service into a Helm chart. It signs the chart with cosign, pushes it to the Kore registry, and Argo CD syncs it by its digest.

The [platform rules of AGENTS.md](../../../principles/platform/README.md) already require images by signed digest, never by tag. This decision applies the same rule to charts.

[Deliver platform configuration through the platform Argo CD](../../portal/decisions/0043-platform-configuration-through-argo-cd.md) already hands platform charts to Argo CD from the platform OCI registry. [Publish signed configuration charts from main for local proofs](../../platform-releases/decisions/0138-publish-signed-configuration-charts-from-main-for-local-proofs.md) records that no kore code verifies a chart signature at run time.

[Write the ADR that keeps tenant state in PostgreSQL, and change the AGENTS.md rule](https://github.com/corekraft/kore/issues/5214) is still a ticket. Until it merges, this ADR relies on the spec for that decision.

## Decision

For each accepted change to a service, the Kore API:

- renders the objects of that service for one environment into one Helm chart;
- signs the chart with cosign;
- pushes the chart to the Kore registry;
- and Argo CD syncs the chart by its digest.

There is one chart for each service and each environment.

A rollback sets the previous digest. The Kore API keeps the history of each digest, so a rollback names a digest that the history already holds.

This refines the decision that platform charts reach Argo CD from the OCI registry. For tenant services, the Kore API renders the charts.

### The signature check is an open item

No pinned source states that Argo CD or the policy controller checks a cosign signature on an OCI Helm chart. The pinned docs say that no live run of the digest form exists. So this ADR does not claim that any check runs.

The open item closes when a live proof on kore-nonprod shows both:

- Argo CD refuses a chart with a bad or missing signature;
- Argo CD syncs a chart with a good signature by its digest.

Until the team records that proof, the digest pin is the only enforced control on what Argo CD syncs.

The proposed [vps v1 is every applicable flag proven live, one per run, from release locks](../../../decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md) names a chart-signature check for the platform chart lock. It does not name the tenant charts. They need their own proof.

## Consequences

- Argo CD syncs each change by digest. A tag never selects a tenant chart.
- A rollback moves the digest back. It does not rebuild a chart.
- The digest history is tenant state, so it lives in the Kore API database. A rebuild restores that database before a tenant syncs. [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190) requires this.
- No signature check runs at sync time until the open item closes. A reader must not treat the signature as a gate.
- The renderer, the signing, the push and the digest history come in later steps of the spec's chain. This ADR contains no code.
