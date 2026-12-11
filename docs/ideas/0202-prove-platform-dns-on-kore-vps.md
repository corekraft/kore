---
summary: The platform DNS rewrites the platform zone on kore-vps, and the kore-platform-dns row reports ready
hypothesis: With platform-dns on and the kore-host-addresses ConfigMap in kore-system, kore platform up installs the platform DNS on kore-vps, and names under the platform zone resolve to the gateway Service.
expected-outcome: kore platform up exits 0, the kore-platform-dns row reports ready, the CoreDNS deployments are ready, and a lookup of probe.internal.corekraft.ca returns the gateway Service address while a lookup of ghcr.io still resolves.
measurement: From the Mac, in order: kubectl --context kore-vps --namespace kore-system get configmap kore-host-addresses, which prints the ConfigMap with its public and tailnet keys; kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>, which exits 0; kore platform status --environment vps --json, which prints the kore-platform-dns row as ready; kubectl --context kore-vps --namespace kore-dns get deployment platform-dns, which prints 1/1 ready; kubectl --context kore-vps --namespace kube-system rollout status deployment/coredns, which prints successfully rolled out; then nslookup probe.internal.corekraft.ca and nslookup ghcr.io from a temporary pod, which print the gateway Service address and a ghcr.io address.
safety-pattern: feature-flagged
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4546
outcome: confirmed
---

# Idea 0202: Prove platform-dns on kore-vps

The platform DNS is the `kore-platform-dns` component, the `infra/charts/platform-dns` chart in the `kore-dns` namespace. It is on only while `platform-dns` is on. Its `platform.override` rewrites the platform zone `corekraft.ca` to the gateway Service through the `coredns-custom` ConfigMap in `kube-system`. The vps overlay holds the flag off, and `platform-dns-host-address` requires it.

## Before the run

1. These runs have passed first: `k3s-registry-trust`, `platform-organization-service-apis` and `platform-argocd-delivery`. They ran in the order that [the order of the next runs](https://github.com/corekraft/kore/issues/1404#issuecomment-7586533657) lists. They ran on the pinned commit `b862d07ab7b3489c580059e5321bc305bd808c72` with the v0.61.0 lock files. See [the order of the next runs](https://github.com/corekraft/kore/issues/1404#issuecomment-7586533657).
2. The proof branch holds only this flag on, plus the flags that passed earlier in the order.
3. The ConfigMap `kore-host-addresses` exists in `kore-system`, and command 1 passes before `up`. The host publishes it through `infra/hosts/vps/roles/k3s/templates/kore-host-addresses.yaml.j2`. With only `platform-dns` on, `up` does not check the ConfigMap, so command 1 is the only guard. The refusal that names the host command comes with `platform-dns-host-address`, which the [next idea](0203-prove-platform-dns-host-address-on-kore-vps.md) turns on.
4. While `platform-argocd-delivery` is on, `kore platform up` writes the URL of `origin` and `HEAD` into Argo CD. The checkout must meet three conditions. Its `origin` URL is `https://github.com/corekraft/kore.git`, with no credential. Its `HEAD` is a commit of main. The proof flags stay uncommitted.

## Commands and what each must print

Run every command from the Mac.

1. `kubectl --context kore-vps --namespace kore-system get configmap kore-host-addresses`, before `up`. It prints the ConfigMap with its `public` and `tailnet` keys, and exits 0.
2. `kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>`, with the flag on. It exits 0.
3. `kore platform status --environment vps --json`, after `up`. The `kore-platform-dns` row reports `ready`.
4. `kubectl --context kore-vps --namespace kore-dns get deployment platform-dns`, after `up`. It prints `1/1` ready.
5. `kubectl --context kore-vps --namespace kube-system rollout status deployment/coredns`, after `up`. It prints `successfully rolled out`.
6. From a temporary pod, `kubectl --context kore-vps --namespace default run dns-probe --rm -i --restart=Never --image=ghcr.io/corekraft/kore/mirror/argocd-redis:8.6.4-alpine@sha256:2cc044fc5a07c9b701f8f1255a309ae9ad7856e694ac03513bf3648c01e40763 -- nslookup probe.internal.corekraft.ca`, then the same with `nslookup ghcr.io`. The first prints the address of the gateway Service. The second prints a `ghcr.io` address.

Fail: step 2 exits non-zero. Step 3 does not report `ready`. Step 4 or step 5 does not report ready. Step 6 does not return the gateway Service address for the platform name. Step 6 also fails when it does not resolve `ghcr.io`.

## Steps with no command today

The image in step 6 is the `argocd-redis` image, named by the [probe image decision](https://github.com/corekraft/kore/issues/4546#issuecomment-7597959482). It is the mirror image `ghcr.io/corekraft/kore/mirror/argocd-redis:8.6.4-alpine@sha256:2cc044fc5a07c9b701f8f1255a309ae9ad7856e694ac03513bf3648c01e40763`. It has the same tag and digest as the `argocd-redis` entry in `infra/catalog/approved-images.yaml`. Its entrypoint runs the arguments as given, so step 6 needs no `--command`. Judge step 6 by the printed addresses. The busybox `nslookup` can exit non-zero when one record type has no answer.

## Common pass list

- Node Ready.
- All pods Running or Completed.
- Each Helm release deployed.
- `kore platform status` exits 0.
- No row that was ready is now not ready.
- `kore-gateway` Programmed.
- Node port 30443 unchanged.
- TLS from the Mac passes on 443 and 30443.
- The outside check shows 80, 443 and 30443 closed.

## Way back

1. `kubectl --context kore-vps --namespace kube-system delete configmap coredns-custom`
2. `kubectl --context kore-vps --namespace kube-system rollout restart deployment/coredns`

Then post the first error. Make no other hand change.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `platform-dns` in vps, then `harness flag activate`.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-dns
- Environment: vps
- Run: vps-dns-portal
- Build: 4797b5327cc293f8a7814f79850fd75f585a273f
- Wiring: platform-dns off; features sha256:f5e8469c99d5b3f7f772d3133eb1343941bf222e0c97f415f04c377bd48e734d
- Path: infra/charts/platform-dns
- Evidence: Combined run of 2026-12-11 from commit 4797b5327: https://github.com/corekraft/kore/issues/1404#issuecomment-7609953538 ; outside check https://github.com/corekraft/kore/actions/runs/48713863551
- Recorded: 2026-12-11

Confirmed. The run used commit 4797b5327cc293f8a7814f79850fd75f585a273f, a commit of main, and the v0.66.0 lock files. It also used an overlay edit that is not committed. The edit turns on platform-dns, platform-portal, portal-staged-install and postgresql-image-mirror. One kore platform up exited 0 and proves platform-dns and platform-portal together. Before up, the ConfigMap kore-host-addresses had its public and tailnet keys. The row kore-platform-dns is ready, the deployment platform-dns is 1/1, and the coredns rollout is successful. From a temporary pod, probe.internal.corekraft.ca gives the gateway Service address, and ghcr.io still resolves. All 51 pods are running, all 37 Helm releases are deployed, and platform status exits 0.
