---
status: accepted
summary: The OpenBao vault stack applies only to the OpenBao that reports the cluster name kore-nonprod, and it reads that name through an ephemeral resource, which refines the pinned OpenTofu vault config record's first apply.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0384: The OpenBao vault stack applies only to kore-nonprod, behind an ephemeral read of the cluster name

Refines: [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md). That record names a vps OpenBao for the first apply.

## Context

The stack's writes include the mount that holds every application secret. A write to the wrong OpenBao must be refused before it happens.

## Decision

- The stack applies only to the OpenBao that reports the cluster name `kore-nonprod` at `sys/config/state/sanitized`. The stack holds that name in its own code. It refuses another name, no name or no data. Another target, vps included, needs a later record.
- Each of the five objects depends on an ephemeral `vault_generic_secret` that reads the name through the client that writes.
- The reader account name, the auth mount and the API host are fixed values in `main.tf`. No variable names them, so a run cannot set them. A run sets the target address and the CA certificate. Before the first apply, the CA certificate is checked against the `ca.crt` key of the `kube-root-ca.crt` ConfigMap that the cluster publishes.

## Why

- An ephemeral resource opens again at apply, so a saved plan stops before its first write when the target's name is wrong. A data source is not read again for a saved plan.
- A gate resource that is replaced on each plan breaks the empty second plan that the pinned OpenTofu vault config record requires.
- The first apply moves from the vps OpenBao that the refined record names to kore-nonprod, because the name identifies the target and only the nonprod server config sets it, as [A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role](0351-a-worker-credential-lives-below-kore-workers-and-the-credential-provider-reads-it-with-its-own-policy-and-role-beside-the-kore-suborgs-role.md) also requires. A gate that accepts only that name therefore accepts only nonprod. A vps apply waits behind the `openbao` flag and its own live proof, a separate gate that the refined record already names. The gate on kore-nonprod was decided on [Give each namespace a per-key scope on the platform-secrets store, before app secrets reach nonprod or prod](https://github.com/corekraft/kore/issues/6265).
- No OpenBao reports the name `kore-nonprod` until the nonprod server config sets it. That config is owned by [Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag](https://github.com/corekraft/kore/issues/6645). It must merge before the nonprod OpenBao starts for the first time, because an OpenBao that started earlier can keep its old name. Until it merges, every apply refuses.

## Consequences

The offline tests run against a fake OpenBao, because the pinned OpenTofu cannot mock an ephemeral resource. This record does not decide an apply.

Refined by: [The OpenBao stacks take an expected cluster name, kore-local or kore-nonprod, and make the snapshot policy and role in every run](0458-the-openbao-stacks-take-an-expected-cluster-name-kore-local-or-kore-nonprod-and-make-the-snapshot-policy-and-role-in-every-run.md). That record replaces the name `kore-nonprod` held in the code with the name that each run gives.
