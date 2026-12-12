---
summary: Kore owns metrics-server and the Gateway API CRDs on kore-vps, so k3s packaged add-ons turn off behind k3s-packaged-addons-off
hypothesis: With k3s-packaged-addons-off on, k3s installs neither metrics-server nor gateway-api-crd on kore-vps, so each resource has one owner and the Gateway API CRDs move from v1.6.3 to Kore's v1.7.0
expected-outcome: After a flagged live run on kore-vps: no gateway-api-crd HelmChart or Helm release in kube-system, no k3s metrics-server Deployment or APIService v1beta1.metrics.k8s.io, and the CRD annotation gateway.networking.k8s.io/bundle-version reads v1.7.0
measurement: The checks in steps 3 and 5 of the platform-ownership decision on [Give kore-vps one owner for the Gateway API CRDs and for metrics-server](https://github.com/corekraft/kore/issues/3961), run once from a checkout of the flag-on proof head, then recorded with harness outcome record --kind verification --source live-run --flag k3s-packaged-addons-off --environment vps
safety-pattern: feature-flagged
date: 2026-12-08
issue: 3961
outcome: confirmed
---

# Idea 0178: Turn off the k3s packaged metrics-server and Gateway CRDs on kore-vps behind a flag

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: k3s-packaged-addons-off
- Environment: vps
- Build: 55cd1d6ceeec4331bb7ed56679c28fddd04f779e
- Wiring: k3s-packaged-addons-off on; features sha256:c1897193c3616701bd347bd47dc332dabcc61e46ab4f761dd9f2c37ec9b8da0d
- Path: k3s disable list on kore-vps: metrics-server, gateway-api-crd (infra/hosts/vps/roles/k3s/templates/config.yaml.j2)
- Evidence: 2026-12-09 UTC: vps-apply at 55cd1d6ce (2026-12-08), platform bootstrap at 9ef30226d, checks on https://github.com/corekraft/kore/pull/3969#issuecomment-7537665409
- Recorded: 2026-12-09

With the flag on, kore-vps has no k3s gateway-api-crd chart or release and no metrics-server Deployment or APIService. Each Gateway API CRD reads v1.7.0, applied by platform bootstrap from the unmerged istio-cni head 9ef30226d, whose catalog matches main. This does not show that the platform converges.
