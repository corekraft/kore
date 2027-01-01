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
- [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md). The restore login layer adds one mount, one role and one policy, and replaces the self-initialization audit enable with a config `audit "file" "file"` stanza. Self-initialization makes them before the first OpenTofu run. They exist only while the flag is on and only for a rebuild.
- [The OpenBao stacks take an expected cluster name, kore-local or kore-nonprod, and make the snapshot policy and role in every run](0458-the-openbao-stacks-take-an-expected-cluster-name-kore-local-or-kore-nonprod-and-make-the-snapshot-policy-and-role-in-every-run.md). The restore login's role and policy are self-initialization's. They exist only while the flag is on and only for a rebuild. The snapshot policy and role are separate, and every OpenTofu run makes them. The restore layer sets the cluster name that this record expects for nonprod.
- [The kore-suborgs role and its templated policy are OpenTofu's, as the fallback of 0167](../../../decisions/0212-the-kore-suborgs-role-and-its-templated-policy-are-opentofu-s-as-the-fallback-of-0167.md). Self-initialization gains the restore login's mount, role and policy only while the flag is on and only for a rebuild. It keeps no other role or policy.

## Context

The nonprod OpenBao render had one Kubernetes auth path. A restore of the raft snapshot needs a login that can do no more than that one write. That login cannot share the path of the other logins.

## Decision

- The restore layer of the nonprod OpenBao render has its own Kubernetes auth mount, `kore-backup-restore`.
- One role binds the ServiceAccount `kore-backup-openbao-restore`, with a token lifetime of 900 seconds.
- One policy allows `update` on `sys/storage/raft/snapshot` and nothing else.
- The policy has a lifetime of 8 hours (`ttl = "8h"`), counted from the first start of the store, when self-initialization runs one time. After the 8 hours, the login still gives a token, but the token has no right, and the restore command refuses the restore. Nothing makes the policy again in the same store, so the rebuild starts from its first step on a fresh store. The removal of the old store needs the yes of the owner, so the restore must start within 8 hours of the first start. The token lifetime of 900 seconds does not change. The sentence about the token is not checked against the OpenBao 2.7.3 source.
- The layer replaces the self-initialization audit enable with a config `audit "file" "file"` stanza. The audit block writes the audit log; OpenBao 2.7.3 refuses the audit request in self-initialization.
- The layer renders only while the flag `openbao-restore-login` is on. The flag is off in every environment overlay and applies to nonprod only. No change in this record turns it on.
- The operator login of the same chain is to get its own flag, `openbao-operator-login`. That flag is not declared yet. This record holds no check for it. Condition 4 names the check that must be on main first.
- The recorded exception [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) covers the seal key. This record adds no new exception for it. [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621) places the file under /run/kore/openbao.
- The activation runs in git and cannot read a host. So the flag has no precheck for the seal file. The host path type Directory refuses today. The kubelet refuses to start the pod, and its event names the missing path.

  The spec asserts this type in the test `mounts the static seal key read-only at the path the restore layer reads it, from the memory-only seal host path` in `tools/kore/integration/config/nonprod-openbao-restore-login.spec.ts`. Until that check exists, a missing path shows in Kore only as a timeout of the wait on `statefulset/openbao`. That wait names no cause. Only the event of the pod names the missing path.
- The missing precheck for the seal file is an exception to a check before activation. It ends at ticket [Restore an OpenBao snapshot from the controller into a fresh instance](https://github.com/corekraft/kore/issues/1660). The rebuild steps in that ticket check the key file as their first step and name the path. Look at this exception again on 2027-01-31 at the latest.
- Self-initialization makes the restore login. A fresh OpenBao has no login that OpenTofu can use, so the restore login must exist before the first run. Self-initialization applies only while the flag `openbao-restore-login` is on, and only for a rebuild. Self-initialization is the only writer of the mount `kore-backup-restore`, its role and its policy. OpenTofu declares none of them.
- The layer sets `cluster_name = "kore-nonprod"`. The common memory seal layer sets none. The OpenTofu stacks read the cluster name and refuse any other than the expected one. So a rebuilt nonprod store must have this name from its first start.

Owners: The product data-protection owns the namespace kore-backup. Its name is the value backupJobs.namespace in infra/charts/platform-config/values.yaml. The template infra/charts/platform-config/templates/namespaces.yaml creates the namespace.

The product data-protection owns the ServiceAccount kore-backup-openbao-restore. The chart `platform-config` declares the ServiceAccount `kore-backup-openbao-restore` while `openbao-restore-login` and `database-backups` are both on. The restore command of [Restore an OpenBao snapshot from the controller into a fresh instance](https://github.com/corekraft/kore/issues/1660) creates nothing. The flag openbao-restore-login does not require database-backups. This change adds no requires entry.

## Conditions before the flag goes on

This is the only list. The flag `openbao-restore-login` stays off in every overlay until each line is true:

1. The flag `openbao` is on for nonprod. It needs the file `infra/environments/nonprod/values/openbao-server-config.yaml` on main. It needs the render test that has both flags on. [A fresh OpenBao gives the restore command one short login, behind a value that is off](https://github.com/corekraft/kore/issues/9527) names the render test. It needs the seal key file under /run/kore/openbao. [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621) places the file there.
2. The restore command is on main. [Restore an OpenBao snapshot from the controller into a fresh instance](https://github.com/corekraft/kore/issues/1660) names it. It has its three refusals. [Request: the OpenBao restore command refuses a store with data and a snapshot without a passed drill](https://github.com/corekraft/kore/issues/9879) names the refusals. It checks that the restore removes the mount, the role and the policy.
3. The chart `platform-config` declares the ServiceAccount `kore-backup-openbao-restore` while the flags `openbao-restore-login` and `database-backups` are both on. The restore command creates nothing. The namespace `kore-backup` exists only while the flag `database-backups` is on.
4. The check that refuses an overlay with both login flags on is on main. [Declare the flag openbao-operator-login only with its login-pair check on the real manifest](https://github.com/corekraft/kore/issues/9875) names the check.
5. The throwaway container proof is green. [A fresh OpenBao gives the restore command one short login, behind a value that is off](https://github.com/corekraft/kore/issues/9527) names the proof.
6. The first step of the rebuild is on main. [Restore an OpenBao snapshot from the controller into a fresh instance](https://github.com/corekraft/kore/issues/1660) holds that step. It checks the seal key file under /run/kore/openbao on the node before OpenBao starts. When the file is missing, it stops and names the path and the fix.

## Why

- A separate mount, role and policy keep the restore login to one path and one operation. A leaked restore token then cannot read a secret. It can replace the whole store while it is valid, for at most 900 seconds. That is why the flag is on only for a rebuild, on a fresh store that holds no data yet.

The request lives in the data-protection backlog.

- A flag keeps the layer out of every render until it is proven, and the off value in every overlay keeps it inert.

## Consequences

- The integration test `tools/kore/integration/config/nonprod-openbao-restore-login.spec.ts` renders and tests the layer.
- The base-equality test is in this pull request, in `tools/kore/integration/config/nonprod-openbao-restore-login.spec.ts`. It compares the restore layer sections with `infra/environments/common/values/openbao-memory-seal.yaml` outside the named differences.
- This record gives no consent to apply the layer to a cluster.
- End of life of the login: The [OpenBao documentation](https://openbao.org/docs/commands/operator/raft/) says that a snapshot restore returns the cluster to the snapshot state. The restore replaces the whole storage, and with it the three objects: the mount, the role and the policy. The restore command in [Restore an OpenBao snapshot from the controller into a fresh instance](https://github.com/corekraft/kore/issues/1660) owns the check.
- End of life of the login, continued: a correct restore leaves none of the three objects. The storage is then that of the snapshot. The snapshot of a finished store holds none of them. A store finishes when its rebuild ends with a green check that the restore removed the three objects. A store that never had this layer finishes at its first start. Before that check is green, the store has no other login, so no backup job can take a snapshot of it.

  If one of the three objects is still there after the restore, the restore did not replace the storage. Or the snapshot came from an unfinished store. Then the restore command ends red and names the object. Nobody removes the object by hand, and the store gets no other login and no value.

  The rebuild starts again from its first step on a fresh store. The removal of the failed store needs the yes of the owner. Condition 2 holds this check.
