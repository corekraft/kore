---
summary: The platform-hostname-ownership flag makes the constraint kore-hostname-ownership audit HTTPRoute hostnames in dryrun mode in local
hypothesis: With platform-hostname-ownership on in local, the constraint kore-hostname-ownership audits the hostname of each HTTPRoute in dryrun mode. An HTTPRoute with a hostname outside the zone of its organization is reported as a violation, and the apply is not refused.
expected-outcome: The audit result of kore-hostname-ownership shows the baseline of violations read before the run. After one HTTPRoute with a hostname outside its organization zone is applied, the audit result shows exactly one more violation, and the apply is not refused.
measurement: Live check in local: read the audit result of the constraint kore-hostname-ownership, which runs in dryrun mode, and record its totalViolations as the baseline. Apply one HTTPRoute with a hostname outside its organization zone. Read the audit result again and check that totalViolations is one more than the baseline.
safety-pattern: dark-launched
date: 2026-12-19
issue: https://github.com/corekraft/kore/issues/6748
outcome: confirmed
---

# Idea 0345: The platform hostname ownership constraint audits HTTPRoute hostnames in local

When platform-hostname-ownership is on in local, the platform installs the constraint kore-hostname-ownership in dryrun mode. The constraint matches only HTTPRoute objects of the group gateway.networking.k8s.io. It does not match a Service claim. It checks the hostname of each HTTPRoute against the zone of the organization that owns the route.

The baseline is not zero. The proof run on [Capability request: name the live check and the idea record that prove policy-inventory in one local run](https://github.com/corekraft/kore/issues/6719) showed it. The audit read totalViolations as 6 before any new object. All 6 are HTTPRoutes outside the zone of their organization. None of them names a reserved label.

The constraint does not read the reserved names. The flag service-listener-sets gates the listener-set constraint, and that constraint reads the reserved names. The reserved-label check therefore belongs to service-listener-sets. It also belongs to [Idea 0346: A platform app answers through the https-platform listener in local](0346-a-platform-app-answers-through-the-https-platform-listener-i.md). This idea does not test a reserved label.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-hostname-ownership
- Environment: local
- Lock: main
- Charts: cert-manager=1.21.3@sha256:9ec67938b2981d8b333af61b3fcf53e26b4f6f5deb7ccda3de4ea116bb373a17; gatekeeper=3.23.1@sha256:a944e64fa3587325b6dde41cd9f4480ee6767ef78346864b5d17469b522a1e55; policy-controller=0.10.8@sha256:71ecc9f1168dd7ad04b2f7456c2d492b5ca3e09a31883bb71f6369213ceeb814; istio-base=1.31.4@sha256:0d02cd6151cb18cc8f32cef7e460f387e2e1f26badb5e628759749790b35004f; metrics-server=3.14.0@sha256:c2ca1185c01e6e7f53dd1b7d131f0c9b3fa50e003ed068b784563a1b5a3422a1; argocd=10.18.0@sha256:9785aff67197402aab26d7ab3928ac8e611c292dacdee47f0e8ded16c2cd5a47; agentgateway-crds=1.7.0@sha256:b76d1fce00ddafc34cb4aac2557848f852b75074715f83d58969f07732ae21df; agentgateway=1.7.0@sha256:88d5226eb65af483bb49dbb3e14081e373cfa683b7bbf82a8609d01381cf8748; istiod=1.31.4@sha256:11897560f1d60f0b2a47660757b7a10f3855f0ce3d89ea4391e0249d5453ac2a; istio-cni=1.31.4@sha256:5fb8196e5eb98983819eef8353b03eab1fac41f17f638db3aa40d65ed9a6e6e7; ztunnel=1.31.4@sha256:d707632e0598cdd58a4125d88c73bec14c8e654e4d5f8bc61258e23a3377c7e0; crossplane=2.4.3@sha256:eeace77cdc7e727a8400cb7a229e290d4d28dd730b440a1b06fb6df4569cd33c; external-secrets=2.14.0@sha256:0a6d9e91b1ff50adfdbf24b50b582babfa7c5b7df42b21974ca4b3fb88ee5e34; cloudnative-pg=0.29.1@sha256:b53d3991fe84bcf38767e7702cae78666265427a127a26fff168ab4207d2b1df; opentelemetry-operator=0.129.0@sha256:c86012279de2d6c22a5a8d88d91d6ea54246fd7b221761796d37106716c2d927; prometheus=29.45.1@sha256:33e4585307a61f464993ae9aac0d4430865e0fcba16a9e13ba199beb63eeb1fb; loki=7.5.0@sha256:bb8b254a57afc6b31ab23a6061216760c91c8ad3499d340442398b88ec603ca8; tempo=1.24.4@sha256:f1f6e318d5bca3b5097cb676077796cdf8135beb2c1f71c4d14614ccf9b0081b; grafana=10.5.15@sha256:c08c87969270402e7d5227edb8385af67cc32ee34817bff89773ad02303b5d79; otel-collector=0.178.2@sha256:4c9732611ab301e1d5532f62fa0c715c2c89765ee74f88ec1825601b3f172324; otel-agent=0.178.2@sha256:4c9732611ab301e1d5532f62fa0c715c2c89765ee74f88ec1825601b3f172324; external-dns=1.24.0@sha256:ebd3e13e32fca4aabf9d07090cca8c4bf4f73bcc89e5254e5650388bdac2e34a; openbao=0.30.8@sha256:a1a202d6300de36b3be9d924d52ba7dd24c6a1c7cd5b660b9bbda975f725f02b
- Build: b63a59de98888f90ca7cc2e3f9f08f9bd273cc99
- Wiring: platform-hostname-ownership off; features sha256:20c86be8cd28bc921648cde5910df8f4094c583906c2728eccf5f729ab7aab7d
- Path: infra/charts/kore-hostname-ownership
- Evidence: https://github.com/corekraft/kore/issues/6719#issuecomment-7867946368
- Recorded: 2026-12-19

Turn-on is proven in local on main fb634314, with the flags policy-inventory and platform-hostname-ownership on in the working tree only. kore platform up exited 0. The constraint kore-hostname-ownership audits HTTPRoute hostnames in dryrun mode. The audit baseline was 4 violations. One HTTPRoute outside the zone of its organization raised it to 5, and the new violation names that route. After removal of the route and its namespace the audit returned to 4. The retained-data snapshots S1 and S2 match: no object missing, no new UID, the same node. Turn-off is not proven.
