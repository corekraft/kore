---
summary: With platform-dns-host-address on, kore platform up on kore-vps keeps the platform DNS ready
hypothesis: With platform-dns and platform-dns-host-address on, kore platform up on kore-vps installs the platform DNS, because the kore-host-addresses ConfigMap exists, and the lookups still pass.
expected-outcome: kore platform up exits 0, the kore-platform-dns row stays ready, and the lookups of probe.internal.corekraft.ca and ghcr.io pass as in the platform-dns idea.
measurement: From the Mac, in order: kubectl --context kore-vps --namespace kore-system get configmap kore-host-addresses, which prints the ConfigMap; kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>, which exits 0; kore platform status --environment vps --json, which prints the kore-platform-dns row as ready; kubectl --context kore-vps --namespace kore-dns get deployment platform-dns, which prints 1/1 ready; then nslookup probe.internal.corekraft.ca and nslookup ghcr.io from a temporary pod, which print the gateway Service address and a ghcr.io address.
safety-pattern: feature-flagged
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4673
---

# Idea 0203: Prove platform-dns-host-address on kore-vps

The flag `platform-dns-host-address` requires `platform-dns`, as `infra/catalog/flags.yaml` declares. With it on, the `infra/charts/platform-dns` chart reads the `kore-host-addresses` ConfigMap in `kore-system` and refuses `up` while that ConfigMap is missing. The vps overlay holds the flag off.

## Before the run

1. The [platform-dns idea](0202-prove-platform-dns-on-kore-vps.md) has passed on kore-vps with its flag on. It passed on the pinned commit `b862d07ab7b3489c580059e5321bc305bd808c72` with the v0.61.0 lock files.
2. The proof branch holds `platform-dns` and `platform-dns-host-address` on, plus the flags that passed earlier in the order.
3. While `platform-argocd-delivery` is on, `kore platform up` writes the URL of `origin` and `HEAD` into Argo CD. The checkout must meet three conditions. Its `origin` URL is `https://github.com/corekraft/kore.git`, with no credential. Its `HEAD` is a commit of main. The proof flags stay uncommitted.

## Commands and what each must print

Run every command from the Mac.

1. `kubectl --context kore-vps --namespace kore-system get configmap kore-host-addresses`, before `up`. It prints the ConfigMap, and exits 0.
2. `kore platform up --environment vps --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>`, with both flags on. It exits 0.
3. `kore platform status --environment vps --json`, after `up`. The `kore-platform-dns` row stays `ready`.
4. `kubectl --context kore-vps --namespace kore-dns get deployment platform-dns`, after `up`. It prints `1/1` ready.
5. From a temporary pod, `kubectl --context kore-vps --namespace default run dns-probe --rm -i --restart=Never --image=ghcr.io/corekraft/kore/mirror/argocd-redis:8.6.4-alpine@sha256:2cc044fc5a07c9b701f8f1255a309ae9ad7856e694ac03513bf3648c01e40763 -- nslookup probe.internal.corekraft.ca`, then the same with `nslookup ghcr.io`. The first prints the address of the gateway Service. The second prints a `ghcr.io` address.

Fail: step 2 exits non-zero, step 3 reports the `kore-platform-dns` row not ready, step 4 does not report ready, or step 5 fails a lookup.

## Steps with no command today

The image in step 5 is the same image as in step 6 of the [platform-dns idea](0202-prove-platform-dns-on-kore-vps.md#steps-with-no-command-today). It is the `argocd-redis` mirror image `ghcr.io/corekraft/kore/mirror/argocd-redis:8.6.4-alpine@sha256:2cc044fc5a07c9b701f8f1255a309ae9ad7856e694ac03513bf3648c01e40763`, named by the [probe image decision](https://github.com/corekraft/kore/issues/4546#issuecomment-7597959482). Its entrypoint runs the arguments as given, so step 5 needs no `--command`. Judge step 5 by the printed addresses. The busybox `nslookup` can exit non-zero when one record type has no answer.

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

Do not run `up` with `platform-dns-host-address` off. The flag only adds a refusal, so turning it off again needs no cleanup of the ConfigMap or of `coredns-custom`.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `platform-dns-host-address` in vps, then `harness flag activate`.
