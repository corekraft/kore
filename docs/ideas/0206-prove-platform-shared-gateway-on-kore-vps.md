---
summary: platform-shared-gateway works live on kore-vps: the shared Gateway, its routes and the tailnet name answer
hypothesis: With platform-shared-gateway on in vps, kore platform up gives the shared Gateway, labelled app namespaces and their routes, and a tailnet member reaches delivery-probe.platform.corekraft.ca on port 443.
expected-outcome: The Gateway listeners https and https-platform are Programmed, node port 30443 is unchanged, both certificates are Ready, each app namespace carries platform.kore.dev/shared-gateway=true with an Accepted <service>-shared route, no app namespace holds a Gateway or LoadBalancer Service, and the tailnet probe answers with a certificate that passes against the in-cluster CA.
measurement: A live run on kore-vps from the checkout of the live runner, checking each item of the pass list with kubectl and a request from a tailnet member.
safety-pattern: feature-flagged
date: 2026-12-10
issue: 4587
outcome: confirmed
---

# Idea 0206: Prove platform-shared-gateway on kore-vps

The shared Gateway serves the app Gateways on kore-vps. The app Gateways got no address on kore-vps in [the live order comment that reports the failed app Gateway addresses](https://github.com/corekraft/kore/issues/1404#issuecomment-7589981286), and this flag is the repair. The model is [platform-shared-gateway works live in local](0049-platform-shared-gateway-works-live-in-local.md). The flag is off in `infra/environments/vps/environment.yaml`.

## Before the run

1. The run starts from the checkout of the live runner, and it needs no run from kore-agents.
2. [Prove platform-argocd-delivery on kore-vps](0181-prove-platform-argocd-delivery-on-kore-vps.md) states the platform-argocd-delivery conditions. The proof run holds `platform-shared-gateway` and `platform-argocd-delivery` on together, because the delivery-probe that step 7 requests is delivered by Argo CD.
3. The proof flags stay uncommitted.

## Commands and what each must print

Run every command from the Mac.

0. `kubectl --context kore-vps --namespace kore-system get service kore-gateway-istio -o wide`, before `up`. It prints the node port 30443, which step 3a compares with.
1. `kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>`, with the flag on. It exits 0.
2. `kubectl --context kore-vps --namespace kore-system get gateway kore-gateway -o yaml`. The listeners `https` and `https-platform` show the condition `Programmed`.
3. `kubectl --context kore-vps --namespace kore-system get certificate kore-platform-wildcard kore-keycloak`. Both show `Ready`.
   3a. `kubectl --context kore-vps --namespace kore-system get service kore-gateway-istio -o wide`, after `up`. Its node port 30443 is unchanged from step 0.
4. `kubectl --context kore-vps get namespaces -l platform.kore.dev/shared-gateway=true`. Each app namespace is listed.
5. `kubectl --context kore-vps get httproute --all-namespaces`. Each `<service>-shared` route shows the condition `Accepted`.
6. `kubectl --context kore-vps get gateway,service --all-namespaces`. No app namespace holds a Gateway or a `LoadBalancer` Service.
7. From a tailnet member, `curl --resolve delivery-probe.platform.corekraft.ca:443:<tailnet address> https://delivery-probe.platform.corekraft.ca/`. It answers, and its certificate passes against the in-cluster CA.

Fail: step 1 exits non-zero, or any step above does not show what it names.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `platform-shared-gateway` in vps, then `harness flag activate`.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-shared-gateway
- Environment: vps
- Run: vps-shared-gateway-argocd
- Build: 271645962df315538eca5032e45979995296c837
- Wiring: platform-shared-gateway off; features sha256:dfd76e6e287b1d40a37bf86cb4fe022aee6367bb402f26f8d57a0fecf4db2751
- Path: kore platform up on kore-vps: the shared Gateway kore-gateway, its listeners and the shared routes of the apps
- Evidence: Run of 2026-12-10 from commit b862d07ab: https://github.com/corekraft/kore/issues/1404#issuecomment-7593220940 ; outside check https://github.com/corekraft/kore/actions/runs/48593874318
- Recorded: 2026-12-10

Confirmed. The run used commit b862d07ab7b3489c580059e5321bc305bd808c72, a commit of main, and the v0.61.0 lock files. It also used an overlay edit that is not committed. The edit turns on platform-organization-service-apis, k3s-registry-trust, platform-argocd-delivery and platform-shared-gateway. kore platform up exited 0.

kore-gateway and its listeners https and https-platform show Programmed=True. Node port 30443 did not change. Both certificates are Ready. Each app namespace has the shared-gateway label and a shared route with Accepted=True. No app namespace holds a Gateway or a LoadBalancer Service.

From the Mac, both app hosts gave HTTP 200 on ports 443 and 30443. The in-cluster CA verified each certificate. One run proves platform-shared-gateway and platform-argocd-delivery together. One pass item did not hold as written. Before up, the routes delivery-probe and golden-path-example had Accepted=True.

Argo CD removed them. The routes delivery-probe-shared and golden-path-example-shared on kore-gateway replace them. Both have Accepted=True. The old app Gateways were not Programmed. No route was on kore-gateway before up.

The advisor ruled this a pass: https://github.com/corekraft/kore/issues/1404#issuecomment-7593762924
