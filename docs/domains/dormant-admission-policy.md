---
status: active
summary: The dormant Admission policy domain: its ADR evidence, its boundaries with the domains that have lanes, its code paths and its open item.
last-verified: 2026-12-12
owner: platform
---

# Admission policy (`policy`)

Part of the [Context map](context-map.md).

Cluster-wide Gatekeeper constraints start in audit and move to deny only from
recorded zero-violation evidence, and the application admission gate opens
only when the platform generation is ready.

- Evidence: [Gate application admission on complete, fail-closed bootstrap](policy/decisions/0004-fail-closed-application-admission-gate.md), [Gatekeeper policy families ship in audit mode, tested with gator](policy/decisions/0017-gatekeeper-policy-families-audit-first.md), [The application admission gate, closed at the end of the foundation](policy/decisions/0054-application-admission-gate-closed-at-foundation.md), [Evidence for identity and policy enforcement](policy/decisions/0059-identity-policy-evidence.md) (constraint promotion), 0067 (the
  gate it opens), 0072.
- Next to the 16: each domain owns its own constraints and policies. Images
  owns image admission ([Trust images by release-automation signature, not by registry](images/decisions/0005-release-automation-signed-image-trust.md), [The image trust authority](images/decisions/0028-image-trust-authority.md), [Application namespace image admission](images/decisions/0032-application-namespace-image-admission.md), [Require digest-pinned images and read the smoke token from the cluster](images/decisions/0073-digest-required-admission.md), [Namespaces delivered from git are enrolled in image admission by their creator](images/decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md), [an application image is bound to its record by one enforce policy per record over its release digests](images/decisions/0185-an-application-image-is-bound-to-its-record-by-one-enforce-policy-per-record-over-its-release-digests.md)); Name serving
  owns the hostname constraint (#1642). Policy owns the engine, the
  audit-first promotion procedure, the shared workload defaults and the gate.
- Next to the 16, on evidence: Evidence and activation owns clearances and
  what a verification outcome proves, including the evidence a promotion reads;
  outcomes are Factory delivery loop's ([Ideas and outcomes are markdown records mirrored to issues](factory/decisions/0079-idea-and-outcome-records.md)). Policy owns only the
  constraint promotion procedure ([Evidence for identity and policy enforcement](policy/decisions/0059-identity-policy-evidence.md), [A repeatable constraint promotion and rollback procedure](policy/decisions/0072-constraint-promotion-procedure.md)), which consumes that
  evidence. The readiness manifest that decides when the gate opens is the
  catalog engine's.
- Code: `infra/policies/gatekeeper/**`, `infra/charts/admission-gate/**`,
  `kore-policy-sync/**`, `kore-workload-defaults/**` and
  `kore-workload-defaults-templates/**` under `infra/charts/`,
  `infra/catalog/gatekeeper-exemptions.yaml`,
  `tools/kore/src/cli/commands-policy.ts`, `tools/kore/src/config/policy-*.ts`
  and `exemption-*.ts`, and the `admission-gate*`, `admission-probe*`,
  `gatekeeper-admission*`, `gate-*`, `gate.live.spec.ts` and `policy-promotion*` modules in
  `tools/kore/src/platform/`. The `image-policy`, `kore-hostname-ownership*`
  and `kore-pvc-ownership*` charts stay with the domains whose rules they hold.
  The hostname test files, `infra/policies/gatekeeper/tests/hostnameownership.yaml`
  and `infra/policies/gatekeeper/tests/objects/host-*.yaml`, are carved out of
  `infra/policies/gatekeeper/**` and stay with Name serving (#2740).
- Items: #2004, untriaged.
