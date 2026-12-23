# Credential provider stack

This stack declares the read-only access of the credential provider to OpenBao
on kore-nonprod: one policy and one Kubernetes-auth role. The provider is the
service in `apps/credential-provider` that reads a worker's credential for the
egress gateway. The contract is
[the worker credential](../../../../docs/domains/secrets/contracts/worker-credential.md).
The decision is [A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role](../../../../docs/domains/secrets/decisions/0351-a-worker-credential-lives-below-kore-workers-and-the-credential-provider-reads-it-with-its-own-policy-and-role-beside-the-kore-suborgs-role.md).

The stack holds no mount and no auth method. The pinned OpenTofu vault config
owns the `secret/` KV v2 mount and the Kubernetes auth method. Read
[The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](../../../../docs/domains/secrets/decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md).

## The target guard

- The stack applies only to the OpenBao that reports the cluster name
  `kore-nonprod`. The commit of `main.tf` holds that name. The stack reads the
  name from the health endpoint at `vault_address`. It refuses any other name,
  and it refuses a target that reports no name.
- `vault_address` has no default. The stack does not read `VAULT_ADDR`. The
  address does not identify the target. The name that the target reports does.
- Prod has no approval for this role. The refusal message says what to set.
- Only the nonprod server config sets the name `kore-nonprod`. Git sets it on no
  other OpenBao. Until the owner of that config merges it, the stack refuses every
  target, and it refuses the real kore-nonprod too.
- The owner of the nonprod server config merges it before the first start of the
  nonprod OpenBao. An OpenBao that started earlier can keep its old name, so setting the
  name later does not help. The wiring of that config is issue
  [Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag](https://github.com/corekraft/kore/issues/6645).
- No prod, vps or common values file sets the name. The spec fails if one does.

## The reach of the role

- The role reads each listed suborg, and each grant name directly below it:
  `secret/data/kore-workers/<suborg>/<grant-name>`. It reads nothing else, and it
  writes nothing.
- The separation between suborgs, and between grants, rests on the check of the
  worker record in Grants. OpenBao does not separate them.

## Revoke

- To revoke one suborg, remove it from `suborgs` and apply. Its read path goes.
  A token with the policy gets permission denied for that suborg on its next
  read.
- To revoke all suborgs, set `suborgs` to `[]` and apply. The policy becomes one
  deny rule below `kore-workers`. Every read gets permission denied.
- To restore, set `suborgs` back and apply.

## The policy and the role

- **The policy.** `policy.hcl.tftpl` renders one path for each suborg in
  `suborgs`, `secret/data/kore-workers/<suborg>/+`, with the read capability
  only. The list has no default, so a run that leaves it out refuses. An empty
  list renders one deny rule, so OpenBao accepts the policy. Each suborg must be
  one DNS label, so no wildcard reaches a path.
- **The role.** The role binds the ServiceAccount `credential-provider` in the
  namespace `kore-credential-provider`, with the audience `openbao`. Its tokens
  live 60 seconds, work for one use and carry no default policy. The names are
  variables, because a later chart can change them.

OpenTofu owns the policy and the role. The stack holds no credential. The
operator token that applies it is short-lived, and it is never stored in this
directory.

The stack declares no backend. `tofu validate` runs offline in CI
(`mise run validate-tofu`). A person runs `tofu plan` and `tofu apply`. Only a
person holds the recovery shares that make the operator token. Read
[The kore-suborgs role and its templated policy are OpenTofu's](https://github.com/corekraft/kore/blob/main/docs/decisions/0212-the-kore-suborgs-role-and-its-templated-policy-are-opentofu-s-as-the-fallback-of-0167.md).
This change holds no apply step.
