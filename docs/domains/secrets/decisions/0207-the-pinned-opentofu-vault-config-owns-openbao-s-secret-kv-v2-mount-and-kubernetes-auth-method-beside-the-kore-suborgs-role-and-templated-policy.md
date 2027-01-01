---
status: accepted
summary: The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount, the Kubernetes auth method and its backend config, beside the kore-suborgs role and templated policy, which reverses "Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg"'s self-initialization-only ownership for those objects.
date: 2026-12-02
last-verified: 2026-12-29
---

# ADR 0207: The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy

Source: [`infra/plans/18-product-lanes.md` § Step 2](../../../../infra/plans/18-product-lanes.md#step-2-decision-pipeline)

Refines: [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), in its section "Open for the owner"; the owner's answer is on [issue #2624](https://github.com/corekraft/kore/issues/2624), 2026-12-02. It reverses [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)'s "self-initialization is the only owner of OpenBao configuration" for the five objects named in the Decision, and nothing else.

Refined by: [The OpenBao vault stack applies only to kore-nonprod, behind an ephemeral read of the cluster name](0384-the-openbao-vault-stack-applies-only-to-kore-nonprod-behind-an-ephemeral-read-of-the-cluster-name.md). That record names the target of the first apply, kore-nonprod, and the read that refuses any other target.

## Context

[Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) runs OpenBao's self-initialization once, and its "Open for the owner" section asks how a new suborg gets its OpenBao role and policy with no human approval. The recommendation there keeps self-initialization the only owner of OpenBao configuration: one Kubernetes-auth role and one templated policy, so that no per-suborg OpenBao object is created.

On 2026-11-28 the owner ruled on [#1594](https://github.com/corekraft/kore/issues/1594) that the pinned OpenTofu `vault` provider owns the `kore-suborgs` Kubernetes-auth role and its templated policy, and that the operator credential is a short-lived token made from the recovery shares with `generate-root`, streamed through stdin and revoked after the run. That ruling named the role and the policy. It did not name an owner for the `secret/` KV v2 mount or for the Kubernetes auth method the role sits on. Those two were put to the owner in a table on the same issue: A, the OpenTofu `vault` config owns all of them; B, self-initialization's `initialize` blocks own the mount and the auth method; C, self-initialization enables them and OpenTofu configures them.

The 2026-11-28 ruling therefore does not decide the mount or the auth method, and no default was taken on silence. On 2026-12-02 the owner answered option A on #2624. That answer, not the 2026-11-28 ruling, settles the mount and the auth method.

A's costs are accepted: OpenTofu becomes a second writer of OpenBao configuration, every converge needs the operator token and a state file, and the policy reads the auth accessor from the same plan. The mount holds every application secret, so a delete or replace of it deletes those secrets. That is why the guards below come before any apply.

No `vault` provider stack exists yet: `infra/tofu/stacks` holds `cloudflare`, `managed-example` and `tailnet`. [#1595](https://github.com/corekraft/kore/issues/1595) adds it. The `openbao` flag is false in every overlay and no vps OpenBao is initialised yet ([#1603](https://github.com/corekraft/kore/issues/1603) is open), so this ADR changes no behaviour and applies nothing.

## Decision

- **The pinned OpenTofu `vault` config owns five objects on OpenBao:** the `secret/` KV v2 mount (`vault_mount`), the Kubernetes auth method (`vault_auth_backend`), its backend config (the cluster host, CA and token-reviewer settings), the `kore-suborgs` role, and its templated policy, which limits a caller to the path named after its own namespace. They live in one stack beside each other, in the repository, pinned to exact provider versions.
- **This reverses [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)'s "self-initialization is the only owner of OpenBao configuration", for these five objects only.** Self-initialization keeps the rest: the server, its Raft storage, the static seal ([The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)), and the audit device. [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)'s recommendation stands otherwise: one role and one templated policy, and no per-suborg OpenBao object.
- **The operator credential is the route the owner approved on 2026-11-28, and this ADR does not re-decide it.** A short-lived token is made with `generate-root` from the recovery shares, streamed through stdin to each OpenTofu apply and to the live spec, never written to disk, and revoked after the run. The token-reviewer mode (a reader JWT with `system:auth-delegator`, or the chart's `authDelegator`) is [#1595](https://github.com/corekraft/kore/issues/1595)'s choice.
- **Before any apply, #1595 carries these criteria:**
  - `lifecycle { prevent_destroy = true }` on the mount and on the auth method;
  - a plan check that fails the run on any delete or replace action against those five objects in `tofu plan`;
  - an empty second `tofu plan` after the first apply;
  - the state holds no token, and no token is written to disk.
- **Applying is not decided here.** The first apply to a vps OpenBao is a later step, behind the `openbao` flag and its live proof.

## Consequences

- [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) is refined, not superseded; its status does not change. Its "Open for the owner" section is answered for these five objects, and [#1594](https://github.com/corekraft/kore/issues/1594) closes on this decision. [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) carries a "Refined by" note that points here.
- The decision is two-way while it is text: the flag is off everywhere and a revert undoes it completely. Once something is applied to vps, a revert no longer undoes cluster state, so that apply is a separate gate.
- The 2026-12-07 default in #2624 is withdrawn. The owner's explicit answer replaces it.
- A plan that deletes or replaces the mount deletes every application secret stored under it, and a replaced auth method breaks every suborg's store until the plan finishes. The guards above stop a normal converge from doing either.
- The `openbao-secret-provider` capability in [`CAPABILITIES.md`](../CAPABILITIES.md) records this ADR in its decided-by list.

Refined by: [Suborg secrets live in their own KV mount kore-suborgs, and the live proof reads <name>/proof in it](0390-suborg-secrets-live-in-their-own-kv-mount-kore-suborgs-and-the-live-proof-reads-name-proof-in-it.md). That record adds the mount `kore-suborgs`, so the stack owns six objects, not five.

Refined by: [The OpenBao stacks take an expected cluster name, kore-local or kore-nonprod, and make the snapshot policy and role in every run](0458-the-openbao-stacks-take-an-expected-cluster-name-kore-local-or-kore-nonprod-and-make-the-snapshot-policy-and-role-in-every-run.md). That record replaces the rule of the 2026-12-27 refinement below, that the stack holds the snapshot role only while the flag `openbao-snapshots` is on. The snapshot policy and role are made in every run.

## Refinement, 2026-12-27: OpenBao reviews each login token with its own service account

This refinement decides the token reviewer only. The switch of platform-secrets stays open in ticket [Switch platform-secrets to OpenBao on vps through a provider value behind a dark flag](https://github.com/corekraft/kore/issues/1595).

### Decision

- OpenBao reviews each login token with the token of its own pod service account.
- The chart value `server.authDelegator.enabled` is true. The chart then binds that account to the cluster role `system:auth-delegator`.
- The auth config sets no `token_reviewer_jwt`. `disable_local_ca_jwt` stays false.
- No client account gets `system:auth-delegator`.

### The snapshot role

- Its name is `kore-openbao-snapshot`, on the auth mount `kubernetes`. Its policy has the same name.
- The policy grants `read` on `sys/storage/raft/snapshot` and on no other path.
- The role binds only the one service account of the snapshot job, in its namespace.
- The stack holds the role only while the flag `openbao-snapshots` is on. The flag is off in each environment. Nobody applies the stack.

### Why

No long-life token then exists, and the OpenTofu state holds no token. OpenBao reads its short-lived token file again.

A reader account with a long-life token puts that token in the state. A client token as its own reviewer needs the cluster role on each client account.

### Price

The service account of OpenBao can ask the cluster whether a token is valid. The cluster role also lets the account ask what a subject may do; it changes nothing. If OpenBao cannot read its own token file, each login fails.

### Checked and not checked

The source of OpenBao 2.7.3 shows this: with a CA set and no `token_reviewer_jwt`, OpenBao still uses its local token. Nobody ran a render or a live login. The pull request that changes the chart value shows with a render that no environment changes.

## Refinement, 2026-12-29: the stack holds the signing objects of the database backup job

This refinement widens the stack scope of this record to the signing objects of the database backup job. It changes no other decision here.

### Context

The backup job signs the SHA-256 digest of each database dump with a key that the store holds, so that a restore can check the dump. The signing objects sit in the same stack, beside the objects of the Decision above. This record did not name them, so its stack scope did not cover them. The stack's README lists them now.

### Decision

- While the flag `database-backups` is true, the stack holds the policy `kore-backup-dump-signing` and the role `kore-backup-dump-signing` on the Kubernetes auth mount. The policy grants `update` on the `sha2-256` sign path of the key and on no other path. The role binds only the service account `kore-backup-daily` in the namespace `kore-backup`, with the audience `openbao-backup-sign`.
- While the flag `database-backups` is true or the variable `dump_signing_key_retained` is true, the stack holds the transit mount `kore-backup-signing` and its one key `backup-dump`, of type ecdsa-p256, never exported, with no plaintext backup and no deletion.
- The output `dump_signing_public_keys` follows the key, not the flag. It lists the public key of every key version, sorted, and holds no secret. It is non-empty while the store holds the key and empty while neither the flag nor the variable is true.
- The signing mount and its key carry `prevent_destroy`. The variable `dump_signing_key_retained` defaults to false. An operator sets it true only on a store that already holds the mount and the key, in the same change that turns the flag false.
- With the flag false and the variable true, the plan removes the signing policy and the signing role only. The backup job then has no access. The mount, the key and the output stay.
- With the flag false and the variable false, a plan on a store that holds the key fails before any write.
- Retiring the key is a separate decision. Neither the flag nor the variable makes it.

### Reason

A restore accepts a signature that one listed key verifies, and git holds that list. A key that a flag change could delete would take every signed dump with it. The mount and the key therefore stay when the flag goes off, and the variable keeps them. The flag off removes the access of the backup job, which the earlier design could not do. The output lets git hold the public keys, which are not secrets.

### Price

A store that holds the key cannot retire it through this stack. The retirement needs its own decision. The operator also sets the variable in the same change as the flag, so the two variables must be read together.

### Checked and not checked

The offline tests render the objects. On 2026-12-29 a throwaway OpenBao container of the pinned image `quay.io/openbao/openbao:2.7.3`, at its pinned digest, held the signing objects. That run was made before the second variable existed. With the flag on, an apply created them and a second plan showed no change. With the flag off, a plan and an apply were both refused before any write, and the role, the policy, the mount and the key stayed. The store refused the delete of the key, because its `deletion_allowed` is false. The plan named the signing mount, not the key, so the key's own `prevent_destroy` was not reached in that run. The container was not a cluster, and no check ran against kore-nonprod. That run covers the path of the flag off with the second variable off.

The path with the second variable on is proved only against the fake OpenBao on 127.0.0.1, by the spec `openbao-vault-stack-signing.spec.ts`. It applies with the flag on, and then plans the flag off with the variable on: the plan deletes the signing policy and the signing role, and no delete of the mount or the key. It also plans the flag off with the variable off on that state: the plan fails with `prevent_destroy`, and it writes nothing. The fake server answers the transit key routes that the stack uses. It does not prove the store's own answers, and it does not prove the key-delete refusal of the store. Nothing was proved against a cluster.
