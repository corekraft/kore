---
status: accepted
summary: Each OpenBao stack takes expected_cluster_name, kore-local or kore-nonprod, with no default, and the openbao-vault stack makes the snapshot policy and role in every run, so the openbao-snapshots flag no longer gates them.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0458: The OpenBao stacks take an expected cluster name, kore-local or kore-nonprod, and make the snapshot policy and role in every run

Source: [`infra/plans/18-product-lanes.md` § Step 2](../../../../infra/plans/18-product-lanes.md#step-2-decision-pipeline)

Refines:

- [The OpenBao vault stack applies only to kore-nonprod, behind an ephemeral read of the cluster name](0384-the-openbao-vault-stack-applies-only-to-kore-nonprod-behind-an-ephemeral-read-of-the-cluster-name.md). The stack no longer holds the name `kore-nonprod` in its code. A run names it.
- [A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role](0351-a-worker-credential-lives-below-kore-workers-and-the-credential-provider-reads-it-with-its-own-policy-and-role-beside-the-kore-suborgs-role.md). The credential-provider stack takes the expected cluster name the same way, and it no longer holds the name in its code.
- [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md). The stack makes the snapshot policy and role in every run. The statement that it holds the role only while the flag `openbao-snapshots` is on no longer holds.

## Context

Each OpenBao stack applies to one cluster. The records above had each stack hold the name `kore-nonprod` in its own code, and the snapshot role of the vault stack depended on the flag `openbao-snapshots`. The code of the snapshot role spec already states that the flag starts the snapshot job only, and that the stack must not read the flag.

## Decision

- Each OpenBao stack takes the variable `expected_cluster_name`. It has no default, and it takes `kore-local` or `kore-nonprod`, and no other value. A run that leaves it out refuses.
- Each OpenBao stack reads the cluster name that the OpenBao reports, and it applies only when that name is `expected_cluster_name`. Each stack refuses a target that reports another name, or no name.
- Only the openbao-vault stack holds the snapshot policy and role. It makes the snapshot policy `kore-openbao-snapshot` and its role `kore-openbao-snapshot` in every run. The credential-provider stack makes neither. The flag `openbao-snapshots` starts the snapshot job only. It does not gate these two objects.

## Why

- A run names its cluster, so the same stack serves the local cluster and the nonprod cluster, and the name still identifies the target. The address does not.
- The spec of the snapshot role states that the stack must not read the flag `openbao-snapshots`, because the flag starts the snapshot job only. So the policy and the role are always made.

## Consequences

- The refusal messages of both stacks name the fix for the cluster that the run names. The nonprod wiring note appears only when the run names `kore-nonprod`.
- No prod, vps or common values file sets the name. The spec for that rule stays in force.
- This record gives no consent to apply either stack to a cluster. No flag turns on.
