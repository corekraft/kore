---
status: proposed
scope: secrets
summary: A worker credential lives at secret/data/kore-workers/<suborg>/<grant-name>, not below the suborg's own path. The credential provider reads it with one read-only policy and one Kubernetes-auth role, which OpenTofu declares in a stack of its own, beside the kore-suborgs role.
date: 2026-12-23
last-verified: 2026-12-27
---

# ADR 0351: A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role

Source: [the secret store layout decision on the ticket of the credential provider's role](https://github.com/corekraft/kore/issues/8388#issuecomment-7970768156).

Declared by: [feat(secrets): the credential provider's OpenTofu stack holds one read-only policy and one Kubernetes-auth role](https://github.com/corekraft/kore/pull/8423).

Refines:

- [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), for the path of a worker credential. That record does not cover that path.
- [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md). This record adds one policy and one role to the objects that OpenTofu owns. Point 12 adds one worker-credential role for each suborg, in the API and in OpenBao. That record does not allow an object for each suborg in OpenBao. For the writes of worker credentials, point 12 departs from that rule.
- [Application secrets never enter git, not even encrypted](0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md), for the caller of the secrets API. That record says "An agent or a person calls it". For a worker credential, only a person calls it.

## Context

[Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) gives each suborg one path for the secrets of its services. A worker credential is not a secret of a service. Agent Substrate's egress gateway asks a credential provider for the credential of one worker, and the provider reads OpenBao once for it.

If a worker credential sat below the suborg's own path, a reader of that suborg could reach it. A Kubernetes Secret that the suborg's store materialises could also carry it. A separate top path keeps worker credentials out of every suborg store. The design does not need a deny rule.

[A suborg is the namespace, quota and trust boundary of its services](../../suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md) reserves the names that start with kore-. No suborg can use the name kore-workers.

## Decision

1. A worker credential lives at `secret/data/kore-workers/<suborg>/<grant-name>`, in the field `value`, in the KV v2 mount `secret/`.
2. The credential provider has one Kubernetes-auth role and one policy. The policy has one path for each suborg, `secret/data/kore-workers/<suborg>/+`, with the read capability only, and no other path.
3. OpenTofu declares that policy and that role in the stack `infra/tofu/stacks/credential-provider`. The mount and the Kubernetes auth method stay with the config that the record above names.
4. The suborg list is an input of the stack. Each suborg is one DNS label. An empty list makes one deny rule below `kore-workers`, so OpenBao accepts the policy and refuses every read below `kore-workers`. The list has no default, so a run that leaves it out refuses.
5. The role binds only the ServiceAccount `credential-provider` in the namespace `kore-credential-provider`. No ServiceAccount of a suborg reader gets the role.
6. One provider role reads every suborg under `kore-workers`. The role reaches one thing: the read of each listed suborg's grant names, each directly below that suborg. The provider's check of the worker record in Grants is the only separation between suborgs and between grants. OpenBao does not separate them.
7. The stack applies only to the OpenBao that reports the cluster name `kore-nonprod`. The stack holds that name in its own code. At apply, the stack reads the name at `sys/config/state/sanitized` through the client that also does the writes. A run refuses before it writes when the target reports another name, or no name. The name identifies the target; the address does not.
8. To revoke one suborg, the person removes it from the list and applies. To revoke every suborg, the person sets the list to empty and applies. A token with the policy then gets permission denied on its next read. The policy and the role carry `prevent_destroy`, so a destroy deletes neither.
9. Only a nonprod server config sets the name `kore-nonprod`. Its wiring is [Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag](https://github.com/corekraft/kore/issues/6645).
10. The owner of that wiring merges the name before the first start of the nonprod OpenBao. The owner turns on the `openbao` flag before that start. An apply of this stack is too late. An OpenBao that started earlier can keep its old name.
11. No prod, vps or common values file sets the name. A spec test fails if one does.
12. Who writes a worker credential:
    - Only a person writes, removes or lists a worker credential, through the secrets API. No service does it. This is a recorded exception to [An agent is a first-class user](../../../principles/platform-agents/an-agent-is-a-first-class-user.md). That principle says an agent does each task that a person can do.
    - Each suborg has a worker-credential role of its own for these operations, in the API and in OpenBao. The service-secret role of a suborg, for the secrets of its services, gives no right below `kore-workers`. Only the worker-credential role does.
    - The write stays behind the first-value gate of the API.
    - The provider stack `infra/tofu/stacks/credential-provider` and the stack of the secrets API take their suborgs from one list. A test compares the two stacks. The stack of the secrets API is not on main yet. This ticket builds it:
      - [Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369)

## Why

- The stronger reason: the value of the credential would pass through the context and the transcript of an agent.
- A second reason: a worker credential can spend money.
- The exception ends with a write that an agent starts. The agent never sees the value in that write.
- One top path keeps worker credentials away from each suborg's store. A reader of a suborg store cannot name the path.
- One read-only role for the provider is smaller than one role per suborg. The separation of suborgs is already a check of the worker record.
- OpenTofu owns the policy and the role. OpenBao's self-initialization runs once, on the first start. It cannot add them to an OpenBao that is already initialised.
- The policy and the role belong to the credential provider. They do not belong to the objects of the vault config. So they sit in a stack of their own. That keeps the provider's state apart from the vault config's state. A change to the provider does not touch the objects that the vault config owns.
- The secrets API logs in to OpenBao with its own service account. It does not use a service account of a suborg. The one templated policy names a path from the namespace of the caller. It cannot keep this login to one suborg.
- One role with one policy for each suborg keeps each login to one suborg. The separation between suborgs then holds in OpenBao. It does not depend only on the code of the API.

## Consequences

- The contract [the worker credential](../contracts/worker-credential.md) names this path.
- The stack README names this record.
- Pull request [feat(secrets): the credential provider's OpenTofu stack holds one read-only policy and one Kubernetes-auth role](https://github.com/corekraft/kore/pull/8423) has the live run that proves the stack. Its comment names the head commit of that run.
- OpenBao refuses an empty policy. An empty suborg list therefore renders the deny rule of decision 4. On a scratch OpenBao, that apply succeeded. A token with the policy then got permission denied for every suborg, and it got its reads back after the list named one suborg again.
- On scratch OpenBao targets, the guard refuses three cases:
  - a wrong name read through the writing client;
  - a saved plan applied to another target;
  - an apply with `-refresh=false` to another target.

  Each refusal writes nothing. A destroy deletes neither resource.
- The guard does not check the TLS identity of the target. It does not stop an edit of the stack.
- The guard of decision 7 and the revoke of decision 8 are proven on a scratch OpenBao. The stack refused a target that reported another name, and it wrote no policy. A token that read a suborg got permission denied after a person removed that suborg from the list.
- This record gives no consent to apply the stack to a cluster, and no flag turns on.
- A new suborg needs two applies before its first worker credential. The stack of the secrets API gets one for the write. The `credential-provider` stack gets one for the read. Until the first one, the API refuses the write and names both applies.
- A made-up role exists only on kore-local, for values that start with `made-up-`: it may create one path in each of the suborgs `acme` and `globex`, it may not read, list or delete, its token lives 60 seconds and is used once, and it binds one service account.

Refined by: [The OpenBao stacks take an expected cluster name, kore-local or kore-nonprod, and make the snapshot policy and role in every run](0458-the-openbao-stacks-take-an-expected-cluster-name-kore-local-or-kore-nonprod-and-make-the-snapshot-policy-and-role-in-every-run.md). That record replaces the name `kore-nonprod` held in the code of the credential-provider stack with the name that each run gives, as decision 7 of this record describes.
