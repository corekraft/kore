# Local environment (`local-environment`)

Part of the [Context map](context-map.md).

A developer brings the whole platform up on one machine with `kore local up`,
resumes it, shares one cluster across worktrees and tears it down.

- Evidence: ADRs 0060 (superseded), 0076, 0085, 0094, 0131.
- Next to the 16: Images owns the registry, the local one included, and local
  signing and publishing into k3d (ADRs 0015, 0083, 0084, 0087, and 0145 for
  reaching the local registry by name); Names and certificates owns
  `kore.internal`, the platform DNS and the local CA (ADRs 0013, 0132, 0135,
  0175, 0176); Evidence and activation owns what a local proof clears (ADR
  0188). Waiting for the API server after k3d starts (ADR 0065) is the catalog
  engine's.
- Code: `tools/kore/src/local/**`, the `k3d-*` and `cluster*` modules in
  `tools/kore/src/cluster/`, `infra/environments/local/**`,
  `tools/kore/src/cli/commands-local.ts`, `tools/kore/src/config/k3d-errors.ts`
  and `tools/kore/src/runtime/host-*.ts`. The k3d registry trust and local
  image modules in `tools/kore/src/images/` stay with Images.
- Items: #2052, untriaged.
