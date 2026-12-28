---
status: accepted
summary: The secrets-api stack takes expected_cluster_name, kore-local or kore-nonprod, with no default, in the same form as the openbao-vault and credential-provider stacks, and it refuses the prod name in its variable validation and by the reported cluster name.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0459: The secrets-api stack takes an expected cluster name, kore-local or kore-nonprod, and refuses prod in two places

Source: [`infra/plans/18-product-lanes.md` § Step 2](../../../../infra/plans/18-product-lanes.md#step-2-decision-pipeline)

Refines: [The OpenBao stacks take an expected cluster name, kore-local or kore-nonprod, and make the snapshot policy and role in every run](0458-the-openbao-stacks-take-an-expected-cluster-name-kore-local-or-kore-nonprod-and-make-the-snapshot-policy-and-role-in-every-run.md). That record held the secrets-api stack to `kore-nonprod` in its code, and its bullet on that stack now says what this record decides. No other record holds the secrets-api stack to `kore-nonprod`. The stack's README held it there too, and the same change updates the README.

## Context

[The OpenBao stacks take an expected cluster name, kore-local or kore-nonprod, and make the snapshot policy and role in every run](0458-the-openbao-stacks-take-an-expected-cluster-name-kore-local-or-kore-nonprod-and-make-the-snapshot-policy-and-role-in-every-run.md) gave the openbao-vault and credential-provider stacks a run-time cluster name. The secrets-api stack kept `kore-nonprod` in its code. That left three OpenBao stacks in two forms, and a reader of the secrets-api stack could not see the name that its run checks.

## Decision

- The secrets-api stack declares the variable `expected_cluster_name` in the form of the openbao-vault stack. It has no default, and it takes `kore-local` or `kore-nonprod`, and no other value.
- The stack applies only to the OpenBao that reports the name that `expected_cluster_name` names. It refuses any other reported name, and it refuses a target that reports no name or no data.
- The stack refuses the prod name in two places. The variable validation refuses it before any read. The reported cluster name check refuses a prod OpenBao even when a run names a valid name.
- Each refusal message names the fix for the name that the run gives. For `kore-local` it names the local server config. For `kore-nonprod` it names the nonprod server config and the wiring that owns it.
- No prod, vps or common values file sets the name.

## Consequences

- The secrets-api stack holds no cluster name in its code. Its offline tests set the name in each `variables` block, and a live run sets `TF_VAR_expected_cluster_name`.
- The spec that checks the `expected_cluster_name` rule of each OpenBao stack now covers the secrets-api stack too.
- Until the nonprod server config sets the name, a run that names `kore-nonprod` refuses every target, as the openbao-vault stack's README already says.
- Nothing applies the stack. No flag turns on, and this record gives no consent to apply the stack to any cluster.
