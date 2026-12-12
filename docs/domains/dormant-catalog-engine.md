# Catalog engine (`catalog-engine`)

Part of the [Context map](context-map.md).

Kore converges an environment from the catalog: it installs each release in
the catalog's order and phase, waits on readiness checks that also drive
status, diagnoses a failure fast and names its cause, and resumes from a
partial run.

- Evidence: ADRs 0011, 0016, 0021 (redacting rendered output), 0023, 0027,
  0035, 0057, 0063, 0065, 0067 (the readiness manifest), 0086, 0088, 0089.
- Next to the 16: Platform releases owns sizing and the one rollback owner per
  release (ADRs 0150, 0153; #1541, #2122), and the engine applies what it
  decides. Admission policy owns the gate the readiness manifest opens. The
  engine is its own dormant domain, so no capability moves into one of the 16.
  If Platform releases later wants to absorb it, it files a capability
  request. That would move a capability into one of the 16, so it goes to the
  owner as a brief.
- Code: `infra/catalog/components.yaml`, `infra/catalog/readiness.yaml`,
  `infra/helm-plugins/kore-patch/**`, the `bootstrap*`, `readiness*`,
  `fail-fast*`, `reconcile*`, `render*`, `up.ts`, `status*`, `lifecycle*`,
  `patches*`, `apiserver-ready*`, `staged-configuration*`, `crd-ownership-*`,
  `helm.ts` and `helm-support.ts` modules in `tools/kore/src/platform/`, the
  `order*`, `readiness*`, `component-values*`, `crd-ownership*` and
  `patch-validation*` modules in `tools/kore/src/config/`, and
  `tools/kore/src/cluster/readiness.ts`. The domain-specific `helm-*` argument
  modules stay with their domains. The `readiness-gateway*` modules are carved
  out of `readiness*` and stay with Name serving (#2741).
- Items: none.
