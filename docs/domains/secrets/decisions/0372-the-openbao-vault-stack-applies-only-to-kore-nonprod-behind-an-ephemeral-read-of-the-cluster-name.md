---
status: accepted
summary: The OpenBao vault stack applies only to the OpenBao that reports the cluster name kore-nonprod, and it reads that name through an ephemeral resource, which refines the pinned OpenTofu vault config record's first apply.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0372: The OpenBao vault stack applies only to kore-nonprod, behind an ephemeral read of the cluster name

Refines: [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md). That record names a vps OpenBao for the first apply.

## Context

The stack's writes include the mount that holds every application secret. A write to the wrong OpenBao must be refused before it happens.

## Decision

- The stack applies only to the OpenBao that reports the cluster name `kore-nonprod` at `sys/config/state/sanitized`. The stack holds that name in its own code. It refuses another name, no name or no data. Another target, vps included, needs a later record.
- Each of the five objects depends on an ephemeral `vault_generic_secret` that reads the name through the client that writes.

## Why

- An ephemeral resource opens again at apply, so a saved plan stops before its first write when the target's name is wrong. A data source is not read again for a saved plan.
- A gate resource that is replaced on each plan breaks the empty second plan that the pinned OpenTofu vault config record requires.
- Only the nonprod server config sets the name `kore-nonprod`.

## Consequences

The offline tests run against a fake OpenBao, because the pinned OpenTofu cannot mock an ephemeral resource. This record does not decide an apply.
