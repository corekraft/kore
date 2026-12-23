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

- **The policy.** `policy.hcl.tftpl` renders one path for each suborg in
  `suborgs`, `secret/data/kore-workers/<suborg>/+`, with the read capability
  only. The list has no default, so a run that leaves it out refuses. An empty
  list renders an empty policy, which OpenBao refuses: the apply fails and the
  policy stays as it was. Each suborg must be one DNS label, so no wildcard
  reaches a path.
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
