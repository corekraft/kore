---
summary: The controller reaches the kore-vps registry through a port-forward over the kore-vps context, so an image copied there verifies from the Mac
hypothesis: With registry-tailnet-forward on, the controller starts a kubectl port-forward to the in-cluster registry on 127.0.0.1:30500 over the kore-vps context, and an app image already in that registry verifies over it.
expected-outcome: kore app up for a registry image on kore-vps verifies the locked digest over the forward and exits 0, and the forward owner record is written.
measurement: From the Mac, in order: kubectl --context kore-vps --namespace kore-registry get service oci-registry; kore app up <name> --environment vps --image-lock <release images.lock.json>; ls ~/.kore/registry-forward/; kore platform status --environment vps --json. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4028
---

# Idea 0178: Prove registry-tailnet-forward on kore-vps

This idea is the third gap of [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404). The design is the [registry forward over the tailnet](../domains/images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md) decision. The forward code is `tools/kore/src/images/registry.ts`, and the flag is `registry-tailnet-forward` in `infra/environments/vps/environment.yaml`, off today. The forward starts only when the flag is on and the environment is managed with an in-cluster registry.

## Before the run

1. The shared items of the vps proof ideas are true: the [istio-cni values file](https://github.com/corekraft/kore/issues/3960), the [Gateway API and metrics-server owners](https://github.com/corekraft/kore/issues/3961), the [in-cluster CA proof](https://github.com/corekraft/kore/issues/3962), the [name mapping ticket](https://github.com/corekraft/kore/issues/3174), the `kore platform bootstrap --environment vps` run, and the proof branch that holds only this flag on.
2. The node trusts the registry, so the [k3s registry trust idea](0177-prove-k3s-registry-trust-on-kore-vps.md) is proven first. The verify step needs no node pull, but `kore app up` installs workloads that the node then pulls from the registry.
3. An app image is in the vps registry, with its signature, at a digest the release's `images.lock.json` names. **No command puts one there today.** The copy command, [Add a command that copies a candidate image through the registry forward and verifies it](https://github.com/corekraft/kore/issues/3959), is not built, and its three blockers are open. The [registry forward ADR](../domains/images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md) says the copy runs from the agents host. The tailnet policy blocks that host from kore-vps. **Where the copy runs is an open owner decision**, made through the copy ticket.
4. Nothing else holds `127.0.0.1:30500` on the Mac. A forward from another context, such as the k3d forward, makes this one fail closed, which is the intended behaviour.

## Commands and what each must print

Run every command from the Mac.

1. `kubectl --context kore-vps --namespace kore-registry get service oci-registry`. It must print a service with CLUSTER-IP `10.43.0.50` and port `5000/TCP`. This is the address `registry.address` names in the overlay.
2. `kore app up <name> --environment vps --image-lock <release images.lock.json>`, on the proof branch with the flag on. The forward starts on `127.0.0.1:30500`, and cosign prints its verification for the locked digest. The command must exit 0. The ADR says it stops before any cluster change when verification fails, and then exits non-zero with the reason.
3. `ls ~/.kore/registry-forward/`. It must list `kore-vps.json`, the owner record the forward writes.
4. `kore platform status --environment vps --json`. It must print a row named `registry-trust` with status `ready`, which shows the registry CA reads from the cluster.

Pass: steps 1 to 4 print what is named above. Fail: step 2 exits non-zero, or cosign rejects the digest.

## Steps with no command today

- Pushing an image into the vps registry. The copy command is not built (item 3 above). `kore` has no command that calls the copy functions.
- Pulling an image through the forward as a separate step. Step 2 verifies over the forward; the node's pull is checked by the k3s registry trust idea.
- Stopping the forward. The stop rules come from the registry forward decision and the platform stop command: `kore platform stop` leaves a forward running when another process started it, and `--force` stops it. Use that path, never a kill by process name.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The proof branch turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `registry-tailnet-forward` in vps, then `harness flag activate`.
