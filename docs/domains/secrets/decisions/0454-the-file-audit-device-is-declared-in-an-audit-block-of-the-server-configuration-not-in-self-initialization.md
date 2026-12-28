---
status: accepted
summary: The vps OpenBao declares its file audit device in an audit block of its server configuration, not in an initialize block, because OpenBao 2.7.3 refuses the audit request in self-initialization.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0454: The file audit device is declared in an audit block of the server configuration, not in self-initialization

Refines: [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) and [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md). Both say that self-initialization enables the audit device.

## Context

The vps OpenBao enabled its file audit device through an `initialize` block of its server configuration, which ran once on the first start. OpenBao 2.7.3 refuses the audit request in self-initialization, so that block cannot enable the device.

## Decision

- The store declares its file audit device in an `audit` block of the server configuration, at `/openbao/audit/audit.log`, audit-only.
- The server configuration holds no `initialize` block. Self-initialization enables no device.

## Consequences

- The sentences that say self-initialization enables the audit device, in the two records named above, are replaced by this record.
- Nothing in the server configuration runs on the first start. OpenBao stays uninitialised until the operator runs `bao operator init` one time, in their own terminal. Its output never goes in git, a log or a message.
- A missing audit device still fails the readiness check of the platform.
