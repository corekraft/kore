# secrets-api

This is the pinned OpenTofu `vault` config for the secrets API. For each suborg in the `suborgs` input it declares one policy and one role on the Kubernetes auth mount. The role is `secrets-api-<suborg>`. The policy is `secrets-api-<suborg>`. The decision that sets this shape is [The secrets API verifies a Keycloak token and logs in to OpenBao per suborg with its own identity](../../../../docs/domains/secrets/decisions/0432-the-secrets-api-verifies-a-keycloak-token-and-logs-in-to-openbao-per-suborg-with-its-own-identity.md), point 4.

The stack reads the mount `kore-suborgs/`. The stack [openbao-vault](../openbao-vault/README.md) creates that mount, and this stack does not create it.

## What each suborg gets

- A role named `secrets-api-<suborg>`. It binds the ServiceAccount named by `service_account_name` in the namespace named by `service_account_namespace`. It accepts the audience `openbao`. Its tokens live 60 seconds and carry no default policy. Its token gets the suborg's policy alone.
- A policy with three paths:
  - create and update below `kore-suborgs/data/<suborg>/*`;
  - list on the folder `kore-suborgs/metadata/<suborg>/`, so that the store can list the suborg;
  - read, list and delete below `kore-suborgs/metadata/<suborg>/*`.

The policy gives no read of a value. The store reads only metadata, and it writes values.

## Inputs

- `expected_cluster_name`: the cluster that the run names. It has no default, and it takes `kore-local` for the local cluster or `kore-nonprod` for the nonprod cluster, and no other value. A run without it refuses, and a run with the prod name or any other name refuses. A live run sets it with `TF_VAR_expected_cluster_name`.
- `suborgs`: a list of suborg names. Each name holds only lowercase letters, digits and hyphens. A name with any other character is refused. A name that starts with `kore-` is refused, because that prefix is reserved for the platform's own namespaces ([A suborg is the namespace, quota and trust boundary of its services](../../../../docs/domains/suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md)). A name of more than 51 characters is refused, the cap of [a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](../../../../docs/domains/secrets/decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md). Removing a name from the list removes its role and its policy.
- `service_account_name`: the ServiceAccount of the secrets API. The chart in `apps/secrets-api/charts/workload` creates it as `secrets-api`, so a run names `secrets-api`.
- `service_account_namespace`: still open. The repository does not name the namespace of the secrets API yet, so a run must name it.
- `vault_address`: the OpenBao that the stack configures.

## Target guard

The stack applies only to the OpenBao that reports the name in `expected_cluster_name`. It reads `sys/config/state/sanitized` through the same client that writes, and it refuses any OpenBao whose reported cluster name is not that name, or that reports no name or no data. The prod name is refused twice: the validation of `expected_cluster_name` refuses it, and a target that reports the prod name fails the same check. Each policy and role waits for that read. The read runs again at each apply, because the gate `terraform_data.apply_gate` is replaced on every plan. The wiring of the nonprod server config is the issue titled [Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag](https://github.com/corekraft/kore/issues/6645).

## Tests

`tofu test` runs with mock providers. The policy and role tests check the rendered policy text, the role settings, the removal of a suborg, and the name rule. The guard tests check that a target reporting the expected name applies, and that every other target is refused. The file `expected-cluster-name.tftest.hcl` checks that the name `kore-prod`, the name `kore-vps`, an empty name and every other name are refused at plan, and that `kore-local` and `kore-nonprod` pass. Each test file sets `expected_cluster_name` in its `variables` block.

Nothing applies this stack. No flag turns it on, and no command runs against a cluster. Before any apply, these items stay open:

- The ServiceAccount name and namespace of the secrets API are inputs without a value in the repository.
- The token reviewer mode of the auth method is not set. [Switch platform-secrets to OpenBao on vps](https://github.com/corekraft/kore/issues/1595) decides it.
