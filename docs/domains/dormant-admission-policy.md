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

- Evidence: ADRs 0004, 0017, 0054, 0059 (constraint promotion), 0067 (the
  gate it opens), 0072.
- Next to the 16: each domain owns its own constraints and policies. Images
  owns image admission (ADRs 0005, 0028, 0032, 0073, 0181, 0185); Name serving
  owns the hostname constraint (#1642). Policy owns the engine, the
  audit-first promotion procedure, the shared workload defaults and the gate.
- Next to the 16, on evidence: Evidence and activation owns clearances and
  what a verification outcome proves, including the evidence a promotion reads;
  outcomes are Factory delivery loop's (ADR 0079). Policy owns only the
  constraint promotion procedure (ADRs 0059, 0072), which consumes that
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
