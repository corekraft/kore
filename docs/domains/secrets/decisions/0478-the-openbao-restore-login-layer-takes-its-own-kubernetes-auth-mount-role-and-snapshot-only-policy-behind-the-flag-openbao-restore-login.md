---
status: proposed
summary: The restore layer of the nonprod OpenBao render takes its own Kubernetes auth mount, kore-backup-restore, with one role for the ServiceAccount kore-backup-openbao-restore and one policy that allows update on the raft snapshot path only, and it renders only while the flag openbao-restore-login is on, which is off in every overlay.
date: 2026-12-30
last-verified: 2026-12-30
---

# ADR 0478: The OpenBao restore login layer takes its own Kubernetes auth mount, role and snapshot-only policy, behind the flag openbao-restore-login

Source: [feat(secrets): the OpenBao restore login is rendered only while its value is on](https://github.com/corekraft/kore/pull/9801)

Refines:

- [The OpenBao vault stack applies only to kore-nonprod, behind an ephemeral read of the cluster name](0384-the-openbao-vault-stack-applies-only-to-kore-nonprod-behind-an-ephemeral-read-of-the-cluster-name.md). The restore layer is part of the same nonprod render and applies there only.

## Context

The nonprod OpenBao render had one Kubernetes auth path. A restore of the raft snapshot needs a login that can do no more than that one write, so it cannot share the path of the other logins.

## Decision

- The restore layer of the nonprod OpenBao render has its own Kubernetes auth mount, `kore-backup-restore`.
- One role binds the ServiceAccount `kore-backup-openbao-restore`, with a token lifetime of 900 seconds.
- One policy allows `update` on `sys/storage/raft/snapshot` and nothing else.
- The layer renders only while the flag `openbao-restore-login` is on. The flag is off in every environment overlay and applies to nonprod only. No change in this record turns it on.
- The flag `openbao-operator-login` is the operator login of the same chain. The check `loginPairErrors` in [the flag manifest](../../../../tools/kore/src/config/flag-manifest.ts) refuses any overlay that turns both `openbao-restore-login` and `openbao-operator-login` on, so the run fails.
- The flag `openbao-restore-login` goes on only after the seal key file under `/run/kore/openbao` exists. [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621) places that file. Until the file exists, the flag stays off, in every overlay.

## Why

- A separate mount, role and policy keep the restore login to one path and one operation, so a leaked restore token cannot read or write other secrets.
- A flag keeps the layer out of every render until it is proven, and the off value in every overlay keeps it inert.

## Consequences

- The layer is rendered and tested only through the integration test `tools/kore/integration/config/nonprod-openbao-restore-login.spec.ts`.
- The Secrets decision record for the layer's self-initialization, the throwaway container proof, and the bootstrap-exclusivity and base-equality tests of the older local branch are not in this record. They follow in their own changes.
- This record gives no consent to apply the layer to a cluster.
