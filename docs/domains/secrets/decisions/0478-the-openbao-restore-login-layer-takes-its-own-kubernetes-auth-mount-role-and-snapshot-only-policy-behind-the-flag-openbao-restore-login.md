---
status: proposed
summary: The restore layer of the nonprod OpenBao render takes its own Kubernetes auth mount, kore-backup-restore, with one role for the ServiceAccount kore-backup-openbao-restore and one policy that allows update on the raft snapshot path only, and it renders only while the flag openbao-restore-login is on, which is off in every overlay.
date: 2026-12-30
last-verified: 2026-12-30
---

# ADR 0478: The OpenBao restore login layer takes its own Kubernetes auth mount, role and snapshot-only policy, behind the flag openbao-restore-login

Source: [`feat(secrets): the OpenBao restore login is rendered only while its value is on`](https://github.com/corekraft/kore/pull/9801)

Refines:

- [The OpenBao vault stack applies only to kore-nonprod, behind an ephemeral read of the cluster name](0384-the-openbao-vault-stack-applies-only-to-kore-nonprod-behind-an-ephemeral-read-of-the-cluster-name.md). The restore layer is part of the same nonprod render and applies there only.
- [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md). The restore login layer adds one mount, one role and one policy. Self-initialization makes them before the first OpenTofu run. They exist only while the flag is on and only for a rebuild.
- [The OpenBao stacks take an expected cluster name, kore-local or kore-nonprod, and make the snapshot policy and role in every run](0458-the-openbao-stacks-take-an-expected-cluster-name-kore-local-or-kore-nonprod-and-make-the-snapshot-policy-and-role-in-every-run.md). The restore login's role and policy are self-initialization's. They exist only while the flag is on and only for a rebuild. The snapshot policy and role are separate, and every OpenTofu run makes them.
- [The kore-suborgs role and its templated policy are OpenTofu's, as the fallback of 0167](../../../decisions/0212-the-kore-suborgs-role-and-its-templated-policy-are-opentofu-s-as-the-fallback-of-0167.md). Self-initialization gains the restore login's mount, role and policy only while the flag is on and only for a rebuild. It keeps no other role or policy. The OpenTofu stack owns the configuration again after the restore.

## Context

The nonprod OpenBao render had one Kubernetes auth path. A restore of the raft snapshot needs a login that can do no more than that one write. That login cannot share the path of the other logins.

## Decision

- The restore layer of the nonprod OpenBao render has its own Kubernetes auth mount, `kore-backup-restore`.
- One role binds the ServiceAccount `kore-backup-openbao-restore`, with a token lifetime of 900 seconds.
- One policy allows `update` on `sys/storage/raft/snapshot` and nothing else.
- The layer renders only while the flag `openbao-restore-login` is on. The flag is off in every environment overlay and applies to nonprod only. No change in this record turns it on.
- Self-initialization makes the restore login. A fresh OpenBao has no login that OpenTofu can use, so the restore login must exist before the first run. Self-initialization applies only while the flag `openbao-restore-login` is on, and only for a rebuild. After the restore, the OpenTofu stack is the one owner again.
- The flag `openbao-operator-login` is the operator login of the same chain. The check `loginPairErrors` in [the flag manifest](../../../../tools/kore/src/config/flag-manifest.ts) refuses any overlay that turns both `openbao-restore-login` and `openbao-operator-login` on, so the run fails.
- The flag `openbao-restore-login` goes on only after the seal key file under `/run/kore/openbao` exists. [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621) places that file. The key file is a condition of the flag `openbao`. The same ticket names it. Until the file exists, the flag stays off, in every overlay.

## Why

- A separate mount, role and policy keep the restore login to one path and one operation. A leaked restore token then cannot read or write other secrets.
- A flag keeps the layer out of every render until it is proven, and the off value in every overlay keeps it inert.

## Consequences

- The integration test `tools/kore/integration/config/nonprod-openbao-restore-login.spec.ts` renders and tests the layer.
- The base-equality test is in this pull request, in `tools/kore/integration/config/nonprod-openbao-restore-login.spec.ts`. It compares the restore layer sections with `infra/environments/common/values/openbao-memory-seal.yaml` outside the named differences. The bootstrap-exclusivity test is in [`feat(secrets): the OpenBao restore login is rendered only while its value is on`](https://github.com/corekraft/kore/pull/9801), in `tools/kore/src/config/flag-manifest-login-pair.spec.ts`. The throwaway container proof is not built yet.
- This record gives no consent to apply the layer to a cluster.
