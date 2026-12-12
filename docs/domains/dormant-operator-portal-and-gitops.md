---
status: active
summary: The dormant Operator portal and GitOps domain: its ADR evidence, its boundaries with the domains that have lanes, its code paths and its open items.
last-verified: 2026-12-12
owner: platform
---

# Operator portal and GitOps (`portal`)

Part of the [Context map](context-map.md).

Operators see services in Backstage, and Argo CD syncs the configuration phase
and service workloads from git.

- Evidence: ADRs 0041, 0043, 0111, 0180.
- Next to the 16: App release pipeline drives app delivery through the Argo CD
  Applications it watches (#1577); Platform releases owns the rule that an
  Argo CD-owned release never rolls back through Helm (#1541, #2122). Portal
  owns running Argo CD and Backstage, not those rules. Identity provides the
  portal's sign-in.
- Code: `infra/charts/platform-backstage/**`, `platform-config/**` and
  `platform-config-delivery/**` under `infra/charts/`, `images/backstage/**`,
  and the `backstage-*` and `portal-secrets*` modules in
  `tools/kore/src/platform/`. The `golden-path-delivery` chart, which delivers
  services through Argo CD, stays with App release pipeline. The gateway
  templates, `platform-config/templates/gateway*.yaml`, are carved out of
  `platform-config/**` and stay with Name serving (#2739).
- Items: #2037 (the Backstage proxy after a Keycloak upgrade) is open,
  `ready-for-agent` and not paused; #1358 is paused. #2037 is the one item that
  could give portal a lane: portal starts one when the owner ranks portal or
  #2037, and until then #2037 waits unranked, labelled `product-portal`.
