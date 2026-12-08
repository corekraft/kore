---
summary: Kore owns metrics-server and the Gateway API CRDs on kore-vps, so k3s packaged add-ons turn off behind k3s-packaged-addons-off
hypothesis: With k3s-packaged-addons-off on, k3s installs neither metrics-server nor gateway-api-crd on kore-vps, so each resource has one owner and the Gateway API CRDs move from v1.6.3 to Kore's v1.7.0
expected-outcome: After a flagged live run on kore-vps: no gateway-api-crd HelmChart or Helm release in kube-system, no k3s metrics-server Deployment or APIService v1beta1.metrics.k8s.io, and the CRD annotation gateway.networking.k8s.io/bundle-version reads v1.7.0
measurement: The checks in steps 3 and 5 of the platform-ownership decision on [Give kore-vps one owner for the Gateway API CRDs and for metrics-server](https://github.com/corekraft/kore/issues/3961), run once from a checkout of the flag-on proof head, then recorded with harness outcome record --kind verification --source live-run --flag k3s-packaged-addons-off --environment vps
safety-pattern: feature-flagged
date: 2026-12-08
issue: 3961
---

# Idea 0178: Turn off the k3s packaged metrics-server and Gateway CRDs on kore-vps behind a flag
