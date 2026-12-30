---
status: accepted
summary: The openbao-vault, credential-provider and secrets-api stacks take expected_cluster_name, kore-local or kore-nonprod, with no default, and the openbao-vault stack makes the snapshot policy and role in every run, so the openbao-snapshots flag no longer gates them.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0458: The OpenBao stacks take an expected cluster name, kore-local or kore-nonprod, and make the snapshot policy and role in every run

Source: [`infra/plans/18-product-lanes.md` § Step 2](../../../../infra/plans/18-product-lanes.md#step-2-decision-pipeline)

Refines:

- [The OpenBao vault stack applies only to kore-nonprod, behind an ephemeral read of the cluster name](0384-the-openbao-vault-stack-applies-only-to-kore-nonprod-behind-an-ephemeral-read-of-the-cluster-name.md). The stack no longer holds the name `kore-nonprod` in its code. A run names it.
- [A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role](0351-a-worker-credential-lives-below-kore-workers-and-the-credential-provider-reads-it-with-its-own-policy-and-role-beside-the-kore-suborgs-role.md). The credential-provider stack takes the expected cluster name the same way, and it no longer holds the name in its code.
- [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md). The stack makes the snapshot policy and role in every run. The statement that it holds the role only while the flag `openbao-snapshots` is on no longer holds.

Refined by: [The secrets-api stack takes an expected cluster name, kore-local or kore-nonprod, and refuses prod in two places](0459-the-secrets-api-stack-takes-an-expected-cluster-name-kore-local-or-kore-nonprod-and-refuses-prod-in-two-places.md). That record gives the secrets-api stack the same expected name, so the stack no longer holds `kore-nonprod` in its code.

## Context

The openbao-vault and credential-provider stacks each apply to one cluster. The records above had both stacks hold the name `kore-nonprod` in their own code, and the snapshot role of the vault stack depended on the flag `openbao-snapshots`. Until this change, the snapshot role spec required that flag for the policy and role.

## Decision

- The openbao-vault and credential-provider stacks each take the variable `expected_cluster_name`. It has no default, and it takes `kore-local` or `kore-nonprod`, and no other value. A run that leaves it out refuses.
- The openbao-vault and credential-provider stacks each read the cluster name that the OpenBao reports, and each applies only when that name is `expected_cluster_name`. Each refuses a target that reports another name, or no name.
- Only the openbao-vault stack holds the snapshot policy and role. It makes the snapshot policy `kore-openbao-snapshot` and its role `kore-openbao-snapshot` in every run. The credential-provider stack makes neither. The flag `openbao-snapshots` starts the snapshot job only. It does not gate these two objects.
- The secrets-api stack takes `expected_cluster_name` the same way. It has no default, it takes `kore-local` or `kore-nonprod`, and it refuses the prod name in two places: in the variable validation, and by the reported cluster name. [The secrets-api stack takes an expected cluster name, kore-local or kore-nonprod, and refuses prod in two places](0459-the-secrets-api-stack-takes-an-expected-cluster-name-kore-local-or-kore-nonprod-and-refuses-prod-in-two-places.md) makes that change.

## Why

- A run names its cluster, so the same stack serves the local cluster and the nonprod cluster, and the name still identifies the target. The address does not.
- The operator login is to name `kore-openbao-snapshot`. The bootstrap login closes only when each role and policy that it names is there. So the stack makes the snapshot policy and role in every run, and the flag `openbao-snapshots` does not gate them.

## Consequences

- The refusal messages of each stack name the fix for the cluster that the run names. The local config note appears only when the run names `kore-local`, and the nonprod wiring note appears only when the run names `kore-nonprod`.
- This change rewrites the snapshot role spec, `tools/kore/src/config/openbao-snapshot-role.spec.ts`. Its test that the policy and role exist only while the flag `openbao-snapshots` is on becomes a test that they exist in every run.
- No prod, vps or common values file sets the name `kore-local` or `kore-nonprod`. Only the server config of the local or nonprod OpenBao sets them. The spec for that rule stays in force.
- This record gives no consent to apply either stack to a cluster. No flag turns on.
