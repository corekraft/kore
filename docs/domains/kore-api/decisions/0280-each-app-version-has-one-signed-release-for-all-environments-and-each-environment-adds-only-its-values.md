---
status: proposed
summary: CI makes one signed release for each app version, the image digest and one chart for all environments; each environment adds only its hostname, replica count, flag state and secret references, and Argo CD combines them with the chart through an inline values object.
date: 2026-12-13
last-verified: 2026-12-13
---

# ADR 0280: Each app version has one signed release for all environments, and each environment adds only its values

Source: [Decide that each app version has one signed release for all environments, and each environment adds only its values](https://github.com/corekraft/kore/issues/5526), under [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190)

Replaces: [The Kore API renders a signed OCI chart for each service and environment](0275-the-kore-api-renders-a-signed-oci-chart-for-each-service-and-environment.md)

Refines: [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190), at its line that the chart of a service holds its namespace; [Deliver platform configuration through the platform Argo CD](../../portal/decisions/0043-platform-configuration-through-argo-cd.md) is kept as it stands.

## Context

The spec sets the direction. The replaced ADR gives each service one chart for each environment. Under it, the chart that kore-prod runs is a separate artifact from the chart that kore-nonprod proved. This ADR gives every environment the same release, so that a promotion moves a release that was already tested and signed.

## Decision

- CI makes one release for each app version. A release holds the image digest and one Helm chart. Both serve every environment.
- CI signs the image digest and the chart one time for each app version.
- Every environment runs the same image digest. A promotion moves the same release to the next environment. It does not build again.
- Each environment adds only its values. There are exactly four:
  - the hostname;
  - the replica count;
  - the flag state;
  - the secret references. A secret reference names a secret. It never holds a secret value.
- No other field differs between environments. A change to any other field is a new app version and a new release.

### The namespace is derived, not a value

The namespace name is not a chart field and not one of the four values. It is derived from the service, the suborg and the environment, as [Each service gets its own namespace, named by service, suborg and environment](0273-each-service-gets-its-own-namespace-named-by-service-suborg-and-environment.md) sets it. The Kore API puts the namespace name in the destination of the Argo CD Application. The chart takes its namespace from the release namespace. The environment is the only part of the name that changes, so the chart does not carry it.

This refines the line of the spec that the chart of a service holds its namespace. The tenant, organization, product and team labels do not differ between environments, so the chart keeps them.

### Argo CD combines the release and the values

The Application has one source. That source is the chart at the digest of the release, together with an inline values object that the Kore API writes from its PostgreSQL tenant state. The values object is not a file in the registry, and the Application has no second source.

The reason is that one source keeps the chart reference the same text in every environment, so the chart digest is the same in every environment. A values file in the registry would be a second signed or unsigned artifact to build, push and keep in step. A second source would add a second revision to pin and to prove. The inline object needs neither, and the Kore API already holds the values as tenant state.

The values are not covered by the signature, and they are not part of the chart digest. Apart from the destination that names the namespace, an Application holds no field except the chart digest and the four values.

### The signature check is an open item

No pinned source states that Argo CD or the policy controller checks a cosign signature on an OCI Helm chart. The pinned docs say that no live run of the digest form exists. So this ADR does not claim that any check runs.

The open item closes when a live proof on kore-nonprod shows both:

- Argo CD refuses a chart with a bad or missing signature;
- Argo CD syncs a chart with a good signature by its digest, with an inline values object present.

Because the digest is the same in kore-prod, one proof covers both environments. Until the team records that proof, the digest pin is the only enforced control on what Argo CD syncs.

The proposed [vps v1 is every applicable flag proven live, one per run, from release locks](../../../decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md) names a chart-signature check for the platform chart lock. It does not name the tenant charts. They need their own proof.

## Consequences

- Each app version has one release, and every environment runs its digest. A tag never selects a tenant chart.
- A rollback names a digest from the history, and the history is tenant state. The Kore API keeps the history of each digest, and a rollback never rebuilds a chart.
- The values reach Argo CD inline, from tenant state. A rebuild restores the Kore API database before a tenant syncs. [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190) requires this.
- A change to a field other than the four values is a new app version, with a new release and a new digest.
- The prod digest is the same release digest that nonprod ran. [One Kore API serves nonprod and prod, and prod moves only after nonprod is healthy](0277-one-kore-api-serves-nonprod-and-prod-and-prod-moves-only-after-nonprod-is-healthy.md) moves that digest to prod only after nonprod is healthy.
- No signature check runs at sync time until the open item closes. A reader must not treat the signature as a gate.
- The renderer, the signing, the push and the digest history come in later steps of the spec's chain. This ADR contains no code.
