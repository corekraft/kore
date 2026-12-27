---
summary: policy-inventory works live in local
hypothesis: With policy-inventory on in local, kore-policy-sync installs one Gatekeeper Config that syncs five kinds (HTTPRoute, Namespace, Organization, PodDisruptionBudget and HorizontalPodAutoscaler), so the workload-defaults constraint can read them.
expected-outcome: If the run holds, the Argo CD application kore-policy-sync is Synced and Healthy, the Gatekeeper Config config in gatekeeper-system syncs the five kinds, its Gatekeeper pod status shows no error, and every retained-data snapshot keeps the UIDs it had before the run. The recorded outcome will read turn-on proven; turn-off not proven
measurement: Read-only gets of the Application and the Config in local, and three retained-data snapshots (before the run, after policy-inventory, at the end) compared by UID
safety-pattern: feature-flagged
date: 2026-12-19
issue: https://github.com/corekraft/kore/issues/6719
outcome: confirmed
---

# Idea 0347: policy-inventory works live in local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: policy-inventory
- Environment: local
- Lock: main
- Charts: cert-manager=1.21.3@sha256:9ec67938b2981d8b333af61b3fcf53e26b4f6f5deb7ccda3de4ea116bb373a17; gatekeeper=3.23.1@sha256:a944e64fa3587325b6dde41cd9f4480ee6767ef78346864b5d17469b522a1e55; policy-controller=0.10.8@sha256:71ecc9f1168dd7ad04b2f7456c2d492b5ca3e09a31883bb71f6369213ceeb814; istio-base=1.31.4@sha256:0d02cd6151cb18cc8f32cef7e460f387e2e1f26badb5e628759749790b35004f; metrics-server=3.14.0@sha256:c2ca1185c01e6e7f53dd1b7d131f0c9b3fa50e003ed068b784563a1b5a3422a1; argocd=10.18.0@sha256:9785aff67197402aab26d7ab3928ac8e611c292dacdee47f0e8ded16c2cd5a47; agentgateway-crds=1.7.0@sha256:b76d1fce00ddafc34cb4aac2557848f852b75074715f83d58969f07732ae21df; agentgateway=1.7.0@sha256:88d5226eb65af483bb49dbb3e14081e373cfa683b7bbf82a8609d01381cf8748; istiod=1.31.4@sha256:11897560f1d60f0b2a47660757b7a10f3855f0ce3d89ea4391e0249d5453ac2a; istio-cni=1.31.4@sha256:5fb8196e5eb98983819eef8353b03eab1fac41f17f638db3aa40d65ed9a6e6e7; ztunnel=1.31.4@sha256:d707632e0598cdd58a4125d88c73bec14c8e654e4d5f8bc61258e23a3377c7e0; crossplane=2.4.3@sha256:eeace77cdc7e727a8400cb7a229e290d4d28dd730b440a1b06fb6df4569cd33c; external-secrets=2.14.0@sha256:0a6d9e91b1ff50adfdbf24b50b582babfa7c5b7df42b21974ca4b3fb88ee5e34; cloudnative-pg=0.29.1@sha256:b53d3991fe84bcf38767e7702cae78666265427a127a26fff168ab4207d2b1df; opentelemetry-operator=0.129.0@sha256:c86012279de2d6c22a5a8d88d91d6ea54246fd7b221761796d37106716c2d927; prometheus=29.45.1@sha256:33e4585307a61f464993ae9aac0d4430865e0fcba16a9e13ba199beb63eeb1fb; loki=7.5.0@sha256:bb8b254a57afc6b31ab23a6061216760c91c8ad3499d340442398b88ec603ca8; tempo=1.24.4@sha256:f1f6e318d5bca3b5097cb676077796cdf8135beb2c1f71c4d14614ccf9b0081b; grafana=10.5.15@sha256:c08c87969270402e7d5227edb8385af67cc32ee34817bff89773ad02303b5d79; otel-collector=0.178.2@sha256:4c9732611ab301e1d5532f62fa0c715c2c89765ee74f88ec1825601b3f172324; otel-agent=0.178.2@sha256:4c9732611ab301e1d5532f62fa0c715c2c89765ee74f88ec1825601b3f172324; external-dns=1.24.0@sha256:ebd3e13e32fca4aabf9d07090cca8c4bf4f73bcc89e5254e5650388bdac2e34a; openbao=0.30.8@sha256:a1a202d6300de36b3be9d924d52ba7dd24c6a1c7cd5b660b9bbda975f725f02b
- Build: 8fc23f11eb1421249422d63e3e4255b8e76a2934
- Wiring: policy-inventory off; features sha256:20c86be8cd28bc921648cde5910df8f4094c583906c2728eccf5f729ab7aab7d
- Path: infra/charts/kore-policy-sync
- Evidence: https://github.com/corekraft/kore/issues/6719#issuecomment-7867419175
- Recorded: 2026-12-19

Turn-on is proven in local. Argo CD shows the Application kore-policy-sync as Synced and Healthy. The Config syncs the five kinds (HTTPRoute, Namespace, Organization, PodDisruptionBudget and HorizontalPodAutoscaler) and shows no Gatekeeper pod status error. The three retained-data snapshots match, with no object missing and no new UID. Turn-off is not proven. kore platform up exited with code 1 in this run, because it waits for the BackupRequest CRD; the flag did not cause this. The run turned the flag on in the working tree only, on commit 1b4dac58bc344eaf80d2e078b394bcc3cdd27ab6 of main.
