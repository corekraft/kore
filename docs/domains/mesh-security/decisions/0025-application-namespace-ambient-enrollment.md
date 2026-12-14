---
status: accepted
summary: kore app up is the single owner of application namespaces and labels them istio.io/dataplane-mode ambient; Gatekeeper audits that contract.
date: 2026-11-08
last-verified: 2026-11-23
---

# ADR 0025: Application namespaces are created and enrolled by `kore app up`

Source: [`infra/plans/2-implementation.md` § Step 9](../../../../infra/plans/2-implementation.md)

Refines: [Gatekeeper policy families ship in audit mode, tested with gator](../../policy/decisions/0017-gatekeeper-policy-families-audit-first.md) (the
`KoreMeshEnrollment` rule) and [Derive identity from ServiceAccounts and layer authorization](../../identity/decisions/0007-workload-identity-and-layered-authorization.md).

> Refined by [A suborg is the namespace, quota and trust boundary of its services](../../suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md): a suborg's namespace is created and labelled by the Organization composition, so `kore app up` keeps only the reference app's namespace.

## Context

Workloads set `istio.io/dataplane-mode: ambient` on their Pod templates, but
application namespaces carried no label, so the live audit reported mesh
enrollment violations. The namespace was created implicitly by
`helm upgrade --install --create-namespace`, which cannot set labels or
annotations. Platform namespaces come from the `platform-config` chart or the
controller installs.

## Decision

- **One owner.** `kore app up` creates each application namespace with a
  server-side apply (field manager `kore-app`) before either Helm release
  installs, and no release passes `--create-namespace`. The application's
  charts stay provider-neutral and never declare their own Namespace.
- **The contract.** Every application namespace carries
  `istio.io/dataplane-mode: ambient`. The apply is idempotent, so a rerun
  repairs a namespace that lost the label.
- **Audit.** `KoreMeshEnrollment` stays in `dryrun` and flags any Namespace
  without that label. Its exemptions are the minimal system namespaces plus the
  platform-owned namespaces (`kore-system`, `kore-registry`, `observability`,
  `opa-system`), which stay exempt until each is enrolled deliberately with live
  evidence. Promotion to `deny` follows [Gatekeeper policy families ship in audit mode, tested with gator](../../policy/decisions/0017-gatekeeper-policy-families-audit-first.md).
- **Database pods stay out of the mesh.** Namespace-level enrollment would also
  enroll the CloudNativePG instance pods, whose operator (in `cnpg-system`) is
  not meshed and calls the instance manager in plaintext, which the workload
  chart's STRICT `PeerAuthentication` would reject. The local PostgreSQL
  composition therefore sets `istio.io/dataplane-mode: none` through the
  Cluster's `inheritedMetadata.labels`, which CloudNativePG propagates to the
  pods it creates; a pod label overrides the namespace label. The Gatekeeper
  rule inspects only Namespaces, so these pods are not flagged. The chart's
  `PeerAuthentication` is also scoped by selector to the pods labelled
  `app.kubernetes.io/part-of: reference`, matching the selector-based
  authorization policies.
- **Teardown.** `kore app down` still leaves the namespace, as before.

## Consequences

- Namespace creation is a separate, visible mutation in `kore app up`.
- Namespaces created earlier by Helm gain the label on the next `app up`.
- Enrolling platform namespaces, and the Sigstore Policy Controller enrollment
  label, are separate decisions that will extend this contract.
