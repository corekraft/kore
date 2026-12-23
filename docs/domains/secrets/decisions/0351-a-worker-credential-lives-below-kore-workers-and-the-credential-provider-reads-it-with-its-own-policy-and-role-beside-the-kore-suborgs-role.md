---
status: proposed
scope: secrets
summary: A worker credential lives at secret/data/kore-workers/<suborg>/<grant-name>, not below the suborg's own path. The credential provider reads it with one read-only policy and one Kubernetes-auth role, which OpenTofu declares in a stack of its own, beside the kore-suborgs role.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0351: A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role

Source: [the secret store layout decision on the ticket of the credential provider's role](https://github.com/corekraft/kore/issues/8388#issuecomment-7970768156), and [pull request 8415](https://github.com/corekraft/kore/pull/8415), which declares the stack.

Refines: [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), for the path of a worker credential, which that record does not cover; [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md), by adding one policy and one role to the objects that OpenTofu owns.

## Context

[Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) gives each suborg one path for the secrets of its services. A worker credential is not a secret of a service. Agent Substrate's egress gateway asks a credential provider for the credential of one worker, and the provider reads OpenBao once for it.

If a worker credential sat below the suborg's own path, a reader of that suborg could reach it, and so could a Kubernetes Secret that the suborg's store materialises. A separate top path keeps worker credentials out of every suborg store, without a deny rule.

[A suborg is the namespace, quota and trust boundary of its services](../../suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md) reserves the names that start with kore-, so no suborg can be named kore-workers.

## Decision

1. A worker credential lives at `secret/data/kore-workers/<suborg>/<grant-name>`, in the field `value`, in the KV v2 mount `secret/`.
2. The credential provider has one Kubernetes-auth role and one policy. The policy has one path for each suborg, `secret/data/kore-workers/<suborg>/+`, with the read capability only, and no other path.
3. OpenTofu declares that policy and that role in the stack `infra/tofu/stacks/credential-provider`. The mount and the Kubernetes auth method stay with the config that the record above names.
4. The suborg list is an input of the stack. Each suborg is one DNS label. An empty list makes an empty policy, which OpenBao refuses. The list has no default, so a run that leaves it out refuses.
5. The role binds only the ServiceAccount `credential-provider` in the namespace `kore-credential-provider`. No ServiceAccount of a suborg reader gets the role.
6. One provider role reads every suborg under `kore-workers`. The separation between suborgs depends on the provider's check of the worker record in Grants, not on OpenBao.

## Why

- One top path for worker credentials keeps them away from each suborg's store. The reader of a suborg store cannot name the path.
- One read-only role for the provider is smaller than one role per suborg, and the separation of suborgs is already a check of the worker record.
- OpenTofu owns the policy and the role because OpenBao's self-initialization runs once, on the first start, so it cannot add them to an OpenBao that is already initialised.
- The policy and the role belong to the credential provider, not to the objects of the vault config, so they sit in a stack of their own. That keeps the provider's state apart from the state of the vault config, and a change to the provider does not touch the objects that the vault config owns.

## Consequences

- The contract [the worker credential](../contracts/worker-credential.md) names this path.
- The stack README names this record. Its live run is on pull request 8415, at its head commit.
- OpenBao refuses an empty policy. On a scratch OpenBao, an apply with an empty suborg list failed with the error that the policy parameter is empty, and the policy stayed as it was. So the stack needs at least one suborg to apply.
- This record gives no consent to apply the stack to a cluster, and no flag turns on.
