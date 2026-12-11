---
summary: k3s on kore-vps trusts the in-cluster registry CA through the k3s role, so a pull from the registry needs no by-hand CA copy
hypothesis: With k3s-registry-trust on, the k3s role writes the registry's public CA and the registries file on kore-vps, so k3s pulls an image from the in-cluster registry with no certificate error.
expected-outcome: One vps-apply writes the CA file and the registries file, restarts k3s once, and a second vps-check changes nothing; a pull of a registry image on kore-vps succeeds with no x509 event.
measurement: From the Mac, in order: mise run vps-check; mise run vps-apply; mise run vps-check; kubectl --context kore-vps --namespace kore-registry get secret oci-registry-tls --output=name; kore platform status --environment vps --json; kubectl --context kore-vps get events --all-namespaces --field-selector reason=Pulled; kubectl --context kore-vps get events --all-namespaces --field-selector reason=Failed. Each prints what the body names.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4027
outcome: confirmed
---

# Idea 0179: Prove k3s-registry-trust on kore-vps

This idea is the second gap of [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404). The role that reads the flag is in `infra/hosts/vps/roles/k3s`, and the flag is `k3s-registry-trust` in `infra/environments/vps/environment.yaml`, off today. The vps environment is a healthy empty k3s with no Kore release, and every vps flag is off.

## Before the run

Every item below must be true first. Items 1 to 6 are shared by all six vps proof ideas.

1. [Give the vps overlay its istio-cni values file](https://github.com/corekraft/kore/issues/3960) is on main.
2. [Give kore-vps one owner for the Gateway API CRDs and for metrics-server](https://github.com/corekraft/kore/issues/3961) is on main, and the five steps of its decision have run and passed on kore-vps.
3. [in-cluster-ca proves in vps](https://github.com/corekraft/kore/issues/3962) is proven, because the platform's `kore-local-tls` certificate waits on the in-cluster CA.
4. [Flag activate and audit do not count a kore-vps live run for the vps overlay](https://github.com/corekraft/kore/issues/3174) is on main. Until then a kore-vps outcome does not clear a vps activation.
5. `kore platform bootstrap --environment vps` has run from pushed commits, after `mise run build` and `mise run vps-check`.
6. The registry is deployed. `kore platform bootstrap` installs the `oci-registry` component, which is in the bootstrap phase of `infra/catalog/components.yaml`. Its certificate comes from its own self-signed CA, so this flag does not need the in-cluster CA.
7. An image is in the vps registry for the node to pull. **No command puts one there today.** The copy command, [Add a command that copies a candidate image through the registry forward and verifies it](https://github.com/corekraft/kore/issues/3959), is not built. Until it is, the last check below has no command to run.
8. The flag is on only in a proof branch, never in the tracked overlay. Main keeps it off.

## Commands and what each must print

Run every command from the Mac. `kubectl` takes the `kore-vps` context.

1. `mise run vps-check` on the proof branch, before the apply. It runs Ansible in check mode with a diff. It must show two new files, `/etc/rancher/k3s/registry-ca.crt` and `/etc/rancher/k3s/registries.yaml`, and its PLAY RECAP line for `kore-vps` must show `failed=0`.
2. `mise run vps-apply`. Its PLAY RECAP line for `kore-vps` must show `failed=0`, and the handler `Restart k3s` runs once.
3. `mise run vps-check` again, after the apply. Its PLAY RECAP line for `kore-vps` must show `changed=0` and `failed=0`. The task `Trust the registry's CA in k3s` reports ok, not changed. Its diff shows no change to `/etc/rancher/k3s/registry-ca.crt` or `/etc/rancher/k3s/registries.yaml`, so both files exist on the node with the content the role writes.
4. `kubectl --context kore-vps --namespace kore-registry get secret oci-registry-tls --output=name`. It must print `secret/oci-registry-tls`. The role reads only the `ca.crt` key of this Secret.
5. `kore platform status --environment vps --json`. It must print a row named `registry-trust` with status `ready` and detail `registry CA present; every client verifies it`. This row reads the CA from the cluster, not from the node, so it cannot prove the node trusts the CA. Step 6 does that.
6. `kubectl --context kore-vps get events --all-namespaces --field-selector reason=Pulled`. It must list a Pulled event for a pod that runs an image at `10.43.0.50:5000`. Then `kubectl --context kore-vps get events --all-namespaces --field-selector reason=Failed` must list no event for that image whose message holds `x509`. The kubelet's wording is not in this repository, so check the first run's wording and record it.

A fail stops the proof. Step 1 or 2 prints `failed` greater than 0, or the role refuses the Secret because its `ca.crt` holds a private key or no certificate. The role's own text says so before anything is written to the node.

## Steps with no command today

- Putting an image in the vps registry (see item 7 above).
- Any check of the node's registries file. Steps 3 and 6 are the only checks of node trust that exist.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The live run uses a proof branch that turns it on. The flag turns on only after `harness outcome record` with a live-run outcome for `k3s-registry-trust` in vps, then `harness flag activate`.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: k3s-registry-trust
- Environment: vps
- Run: k3s-registry-trust-vps
- Build: b1c1793970a1f084a0637ab9083e2f34985022c3
- Wiring: k3s-registry-trust on; features sha256:567f9dc4dd529527d6f108459ba924ce742d4c0a226a7424c62d8cfdce336cef
- Path: infra/hosts/vps/roles/k3s
- Evidence: Run of 2026-12-10 from proof commit b1c179397: https://github.com/corekraft/kore/issues/1404#issuecomment-7587653106 ; outside check https://github.com/corekraft/kore/actions/runs/48556472472
- Recorded: 2026-12-10

Confirmed. Before the apply, the probe pull ended in an x509 error. vps-apply exited 0 and restarted k3s one time. The next vps-check gave changed=0 and failed=0. The registry-trust row is ready and the same probe ended in an authorization failure with no x509 error. Limits: four other flags were on in the overlay, so the run does not prove this flag alone. No image is in the vps registry, so the run did not meet the idea's successful pull; the decided probe replaces that check and the Pulled event check.
