---
status: accepted
summary: kore platform up writes the registry host's CA entry of argocd-tls-certs-cm under its own field manager. No values file sets the chart's certificates, so each entry has one writer.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0382: The registry CA reaches Argo CD with one writer per entry

Accepted by owner-main on 2026-12-23.

Source: [Prove on kore-nonprod that Argo CD pulls an OCI artifact from oci-registry over TLS with the cluster CA](https://github.com/corekraft/kore/issues/6323).

Refines: [Serve the internal registry over TLS and verify it everywhere](0058-registry-transport-tls.md). That record names the public CA as the only copy that kore distributes. [The delivery source of each release](../../platform-releases/decisions/0296-the-delivery-source-of-each-release.md) requires the Argo CD repository server to trust the registry CA before the first sync.

## Context

Argo CD v3.6.1 reads the TLS trust of each repository host from ConfigMap `argocd/argocd-tls-certs-cm`. Each key is the host name without its port. For the nonprod registry address `10.43.0.50:5000`, the key is `10.43.0.50`. The OCI client takes its root CA from that entry.

The Argo CD release that kore installs with Helm, chart argo-cd 10.18.0, creates the same ConfigMap by default. The chart sets `configs.tls.create` to true. Its data comes only from `configs.tls.certificates`, which defaults to an empty map. The chart's manifest therefore carries no data key.

The trust must not depend on a Helm run of Argo CD. The CA lives in the cluster. Argo CD can leave Helm later, and the trust must survive that move.

## Decision

- **kore writes the registry host's entry.** `kore platform up` reads the field `ca.crt` of Secret `kore-registry/oci-registry-tls`. It applies that one key to `argocd/argocd-tls-certs-cm` with the field manager `kore-argocd-registry-trust`.
- **The chart writes no registry entry.** No values file sets `configs.tls.certificates`. A test scans every environment values file and fails if one sets it. A test also renders the chart and checks that no entry for the registry host appears.
- **Each entry has one writer.** kore owns the registry host's key. The chart owns the object's metadata and writes no data key.
- **A Helm run of the chart keeps the kore entry.** A three-way merge changes only the fields in the last manifest or the new manifest. The kore key is in neither, so the merge leaves it alone. A test runs a Helm upgrade against a live cluster and checks that the entry remains.
- **A changed CA replaces the entry.** The next `kore platform up` applies the new `ca.crt` under the same key and field manager.
- **kore refuses a bad value.** kore refuses a value that is not exactly one certificate. It never reads a key.

## Alternatives not chosen

- **Helm writes the entry through `configs.tls.certificates`.** This gives the release one writer. It puts the registry CA into the release values. It also makes the trust depend on a Helm run of Argo CD, which [owner-main did not accept](https://github.com/corekraft/kore/issues/6323#issuecomment-8004037274).
- **`configs.tls.create` is false behind the flag.** A Helm run would delete the whole ConfigMap, with every entry in it. That breaks the rule that a Helm run keeps the kore entry.

## Consequences

- The object has two field managers. Each data entry has one. The test that scans values files keeps it so.
- A values file that later sets `configs.tls.certificates` fails the scan. Changing that needs a new decision record, because it gives the entry a second writer.
- The live test runs on a throwaway cluster. It proves the Helm behavior for this object. It does not prove the Argo CD sync; that is the live proof on kore-nonprod.

## Way back

Turning the flag off does not remove the entry. Argo CD keeps trusting the registry CA until a person deletes the entry. To delete it, run this command in the cluster context of the environment:

`kubectl --context <context> --namespace argocd patch configmap argocd-tls-certs-cm --type=json --patch '[{"op":"remove","path":"/data/<registry host>"}]'`

Replace `<registry host>` with the host of the registry address, without its port. Run the command only after the flag is off, and only when no repository on Argo CD uses that registry.

## Acceptance criteria

- The scan test `no environment values file sets configs.tls.certificates, so the Argo CD release writes no registry trust entry` passes.
- The render test `the Argo CD chart renders no entry for the registry host, so the kore entry has one writer` passes with upstream charts enabled.
- The live test `a Helm run of the Argo CD chart keeps the entry that kore applies through ensureArgocdRegistryTrust` passes on a throwaway cluster, through the script `test:live:argocd-registry-trust`.
