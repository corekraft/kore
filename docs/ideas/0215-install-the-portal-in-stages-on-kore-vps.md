---
summary: On kore-vps, kore platform up installs platform Keycloak and Backstage after the delivery releases.
hypothesis: With portal-staged-install on in vps, kore platform up installs platform Keycloak and Backstage after the delivery releases, and the up has no OOMKilled pod and no API timeout
expected-outcome: The up log shows the staged order and no API timeout, and the node shows no OOMKilled pod
measurement: Read the up log, the pod states and the node kernel log after a kore platform up on kore-vps
safety-pattern: feature-flagged
date: 2026-12-11
issue: https://github.com/corekraft/kore/issues/4720
outcome: confirmed
---

# Idea 0215: Install the portal in stages on kore-vps

I wrote this record on 2026-12-11, after the runs that it reports. It states no expectation that I wrote before those runs.

The earlier statements are these:

- [The staged portal install works live in local](0073-portal-staged-install-works-live-in-local.md).
- The [decision on the staged install for vps](https://github.com/corekraft/kore/issues/4031#issuecomment-7597953561).
- The [decision to record this flag from the combined run](https://github.com/corekraft/kore/issues/4031#issuecomment-7611111279), which came after the runs.

## What was observed

The first install was on 2026-12-10 with the flag on. Its up log shows this order: the Keycloak operator and the Keycloak provider, then the two delivery releases, then the platform Keycloak and Backstage. That run exited 1, because Backstage failed on a DNS lookup. The log line `context canceled` is Helm that stops after that crash.

The [combined run](https://github.com/corekraft/kore/issues/1404#issuecomment-7609953538) used commit 4797b5327cc293f8a7814f79850fd75f585a273f with the flag on, and shows the same order. It exited 0.

Reads on 2026-12-11 showed these results:

- No pod shows OOMKilled, and the node kernel log since 2026-12-10 has no out-of-memory line.
- The `provider-keycloak` runtime pod restarted 3 times with exit 1 on 2026-12-10, before the first install. These were not OOM kills.
- The two up logs show no API timeout.
- The k3s log shows `http: Handler timeout` at 05:04:34 and 05:26:16 UTC on 2026-12-11. Both are after the combined run ended at 04:26:11.

## Not measured

Nobody measured the CPU of the k3s API server on kore-vps. Nobody compared an install without stages.

## Safety

`feature-flagged`. The flag turns on only after `harness outcome record` with a live-run outcome for `portal-staged-install` in vps, then `harness flag activate`.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: portal-staged-install
- Environment: vps
- Run: vps-dns-portal
- Build: 4797b5327cc293f8a7814f79850fd75f585a273f
- Wiring: portal-staged-install off; features sha256:f5e8469c99d5b3f7f772d3133eb1343941bf222e0c97f415f04c377bd48e734d
- Path: kore platform up on kore-vps: the platform Keycloak and Backstage install after the delivery releases
- Evidence: Combined run of 2026-12-11 from commit 4797b5327: https://github.com/corekraft/kore/issues/1404#issuecomment-7609953538 ; first install of 2026-12-10 for the order, read again on 2026-12-11
- Recorded: 2026-12-11

Confirmed. The up logs show the staged order and no API timeout, and no pod shows OOMKilled. Nobody measured the k3s API server CPU, and nobody compared an install without stages.

I corrected the Build line by hand. The record command wrote the commit of the checkout that recorded the outcome, `ca5221851`. The run used `4797b5327cc293f8a7814f79850fd75f585a273f`.
