---
status: accepted
summary: Suborg secrets live in their own KV version 2 mount kore-suborgs, with a policy that reads only kore-suborgs/data/<its namespace>/*, the OpenBao store reads that mount by default, and the live proof reads and writes <name>/proof in it from the suborg's own namespace, which refines the pinned OpenTofu vault config record to six objects.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0390: Suborg secrets live in their own KV mount kore-suborgs, and the live proof reads <name>/proof in it

Refines: [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md). That record names five objects that OpenTofu owns. This record adds one, the mount `kore-suborgs`, so the stack owns six.

Refines: [The OpenBao vault stack applies only to kore-nonprod, behind an ephemeral read of the cluster name](0384-the-openbao-vault-stack-applies-only-to-kore-nonprod-behind-an-ephemeral-read-of-the-cluster-name.md), for the mount that the stack's target gate covers.

## Context

The vault stack of [feat(secrets): add the OpenBao vault stack with a per-namespace policy](https://github.com/corekraft/kore/pull/8531) gave the `kore-suborgs` policy a read on `secret/data/<its namespace>/*`. A `kore-secret-reader` in any namespace, `kore-workers` included, could then reach a worker credential under `secret/data/kore-workers/`. No suborg reader may reach a worker credential, which [A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role](0351-a-worker-credential-lives-below-kore-workers-and-the-credential-provider-reads-it-with-its-own-policy-and-role-beside-the-kore-suborgs-role.md) keeps apart. The decision on [Give each namespace a per-key scope on the platform-secrets store, before app secrets reach nonprod or prod](https://github.com/corekraft/kore/issues/6265#issuecomment-8009160717) moves suborg secrets to their own mount.

The live proof of the suborg OpenBao access had the path `kore-suborg-<name>/proof`. On main, the composed store `suborg-<name>` admits only the namespace `<name>`, so an ExternalSecret in `kore-suborg-<name>` is refused by the store itself. The decision on [Give each namespace a per-key scope on the platform-secrets store, before app secrets reach nonprod or prod](https://github.com/corekraft/kore/issues/6265#issuecomment-8009166131) replaces that path.

## Decision

- OpenTofu declares the mount `kore-suborgs/` as a KV version 2 mount, with `prevent_destroy` and the target gate, so the stack owns six objects.
- The `kore-suborgs` policy reads only `kore-suborgs/data/<the caller's namespace>/*`. It grants nothing under `secret/`. The role binding does not change.
- The OpenBao store reads the mount `kore-suborgs` by default. Each suborg secret keeps the key `<suborg>/<service>/<name>`.
- The live proof runs in the suborg's own namespace, `<name>`. It writes and reads `<name>/proof` in the mount `kore-suborgs`, with the ServiceAccount `kore-secret-reader`.
- The mount, the policy and the store setting use the one name `kore-suborgs`.
- A caller in namespace `<name>` reads only the keys below `kore-suborgs/data/<name>/`. A path of a namespace `<name>-x` or `<name>--preview` is not below that prefix, because the path ends at the slash.

## Why

- A `kore-secret-reader` in any namespace has no path under `secret/`, today or for a folder that is added later. The worker credentials stay where they are.
- The key form `<suborg>/<service>/<name>` does not change, and a suborg name cannot start with `kore-`, so no key can collide with the mount name.
- The proof in the suborg's own namespace matches the store design and [The kore-suborgs role and its templated policy are OpenTofu's, as the fallback of Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](../../../decisions/0212-the-kore-suborgs-role-and-its-templated-policy-are-opentofu-s-as-the-fallback-of-0167.md), which puts each suborg's reader in its own namespace.

## Consequences

- **The openbao flag is off in every overlay.** No OpenBao holds a stored suborg value yet, so no stored value has to move from `secret/` to `kore-suborgs/`.
- **Who still needs `secret/`.** After this change, only the worker credentials use the `secret/` mount, through the path `secret/data/kore-workers/`. The credential-provider stack holds no mount. The `secret/` KV version 2 mount stays with the vault stack in the [pinned OpenTofu vault config](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md) record, which names the stack that owns it.
- **Callers of the store.** Every caller in the secrets API writes or lists a suborg path, `<suborg>/<service>/<name>`. The one path that names no suborg is refused by the store that serves it. No caller writes a path that is not a suborg path.
- **The reader ServiceAccount is `kore-secret-reader`.** The role, the proof and the store design all name it, so the name is one name everywhere. The name was accepted on 2026-12-23. It replaces the name in point 4 of the decision of 2026-11-28, and that point keeps its ownership ([the comment in Prove how a new suborg gets its OpenBao access with no OpenBao change](https://github.com/corekraft/kore/issues/1594#issuecomment-7242684786)). A service name cannot start with `kore-`, so no service record can create a ServiceAccount with this name. Each other principal that may create a ServiceAccount still can, so an apply request lists them from the cluster.
- The offline tests check that the policy for namespace `kore-workers` grants nothing under `secret/`, that the mount, the policy and the store setting use one name, and that a caller in `<name>` cannot read `<name>-x/` or `<name>--preview/`.
- This record grants no apply and no live run.
