---
status: accepted
summary: The k3s key that encrypts Secrets in the datastore sits in plaintext beside that datastore, is a second recorded exception to "secrets never touch disk in plaintext", is rotated by hand, and is readable by root on the host only.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0260: The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk

Source: [Capability request (Secrets): record the k3s on-disk Secrets key as a second recorded exception](https://github.com/corekraft/kore/issues/4893).
It follows the closed decision on [Secrets encryption in the k3s datastore](https://github.com/corekraft/kore/issues/3244).

Refines: [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md).
It also refines the rule "secrets never touch disk or git in plaintext" in [AGENTS.md](../../../../AGENTS.md).

## Status

Accepted on 2026-12-12.

The closed decision on [Secrets encryption in the k3s datastore](https://github.com/corekraft/kore/issues/3244) chose option A.
Option A records the on-disk key as a second recorded exception.
It sits beside [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md).

[Capability request (Secrets): record the k3s on-disk Secrets key as a second recorded exception](https://github.com/corekraft/kore/issues/4893) proposed this record.

## Context

The vps k3s role sets `secrets-encryption: true` in its config template, [config.yaml.j2](../../../../infra/hosts/vps/roles/k3s/templates/config.yaml.j2). k3s then encrypts Secret objects in its datastore with its on-disk `aescbc` provider.

The key for that provider is a plaintext file at `server/cred/encryption-config.json` in the k3s data directory. It sits beside the datastore that it protects. k3s reads the key from disk each time it starts.

The OpenBao static seal key is the one recorded exception today ([The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)). That record already notes that k3s keeps its Secret-encryption key on the same disks. No record names the k3s key as an exception, so the rule and the node disagree.

## Decision

- **A second exception, named.** The k3s Secrets encryption key at `server/cred/encryption-config.json` in the k3s data directory is the second secret allowed on disk in plaintext. No other secret gains this exception. The OpenBao static seal key keeps its own exception.
- **Placement stays where k3s writes it.** The node keeps the key in the path that k3s uses. No repository file, Helm value, Kubernetes Secret, log or git history holds a copy of it.
- **Read access is root on the host.** Only root on the host reads the key file. No other host account, no pod and no workload reads it.
- **Rotation runs by hand.** An operator rotates the key on the host with `k3s secrets-encrypt rotate-keys`. The [runbook Rotate the k3s Secrets key by hand](../runbooks/rotate-the-k3s-secrets-key.md) names the steps. No schedule, timer or workflow rotates the key.
- **Limit.** A compromise of the host reads both the key and the data. The key sits beside the datastore, so the exception gives no protection against theft of the data volume or of a copy of the datastore. This differs from the OpenBao key, which sits off the data volume.
- **Copies carry the key.** A copy of the k3s data directory carries the key. Where such copies go, and who reads them, belongs to the backup decision.

## Consequences

- The rule "secrets never touch disk or git in plaintext" has two recorded exceptions. Any other plaintext secret on disk is still a violation.
- [AGENTS.md](../../../../AGENTS.md) names both exceptions in its secrets rule.
- Other text in the secrets domain still names one exception until a later change updates it.
- This record changes no code, no flag and no cluster. The config template keeps `secrets-encryption: true`.
- Open for the backup decision: whether copies of the k3s data directory leave the node, and who may read them.
