# secrets-api

This is the pinned OpenTofu `vault` config for the secrets API. For each suborg in the `suborgs` input it declares policies and roles on the Kubernetes auth mount. The roles are `secrets-api-<suborg>`, `secrets-api-removal-<suborg>`, `secrets-api-credentials-<suborg>` and `secrets-api-workers-<suborg>`, and each has a policy of the same name. The removal role is the only role that deletes a service secret for good. The decision that sets this shape is [The secrets API verifies a Keycloak token and logs in to OpenBao per suborg with its own identity](../../../../docs/domains/secrets/decisions/0432-the-secrets-api-verifies-a-keycloak-token-and-logs-in-to-openbao-per-suborg-with-its-own-identity.md), point 4.

The stack reads the mount `kore-suborgs/`. The stack [openbao-vault](../openbao-vault/README.md) creates that mount, and this stack does not create it.

## What each suborg gets

Every role binds the ServiceAccount named by `service_account_name` in the namespace named by `service_account_namespace`. Its tokens live 60 seconds and carry no default policy. Its token gets its own policy alone. The service and worker roles accept the audience `openbao`. The credentials role and the removal role accept the audience `openbao-real-values`, which the API does not use, so no token of the API can log in to them. No policy of this stack gives a read of a value.

| Role | Audience | Policy text, in short |
|---|---|---|
| `secrets-api-<suborg>` | `openbao` | create and update below `kore-suborgs/data/<suborg>/*`; list the folder `kore-suborgs/metadata/<suborg>/`; read and list below `kore-suborgs/metadata/<suborg>/*`; update on `kore-suborgs/delete/<suborg>/*` and `kore-suborgs/undelete/<suborg>/*`. No delete. |
| `secrets-api-removal-<suborg>` | `openbao-real-values` | delete below `kore-suborgs/metadata/<suborg>/*`. No read. |
| `secrets-api-credentials-<suborg>` | `openbao-real-values` | create and update below `secret/data/kore-workers/<suborg>/*`; list the folder `secret/metadata/kore-workers/<suborg>/`; delete below `secret/metadata/kore-workers/<suborg>/*`; update on `secret/delete/kore-workers/<suborg>/*` and `secret/undelete/kore-workers/<suborg>/*`. No read. |
| `secrets-api-workers-<suborg>` | `openbao` | create and update on `secret/data/kore-workers/<suborg>/made-up-*`, and nothing else. |

The service role gives no delete on any metadata path. The removal role deletes the metadata of its own suborg, so a permanent delete needs it. The credentials role removes worker credentials of its own suborg and never reads them. The worker role writes only; its grant names begin with `made-up-`. Its policy grants no right on the service paths, and the service policy gives no right below `kore-workers`.

## Inputs

- `suborgs`: a list of suborg names. Each name holds only lowercase letters, digits and hyphens. A name with any other character is refused. A name that starts with `kore-` is refused, because that prefix is reserved for the platform's own namespaces ([A suborg is the namespace, quota and trust boundary of its services](../../../../docs/domains/suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md)). A name of more than 51 characters is refused, the cap of [a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](../../../../docs/domains/secrets/decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md). A suborg name must not begin with a reserved word of the role names. Removing a name from the list removes its roles and policies.
- `service_account_name`: the ServiceAccount of the secrets API. The chart in `apps/secrets-api/charts/workload` creates it as `secrets-api`, so a run names `secrets-api`.
- `service_account_namespace`: the namespace of the secrets API, `kore-secrets-api`, set in `kore-nonprod.tfvars`. The chart names no namespace, because the release gets it at install. The namespace of the release is not on main, so no test compares it with the chart.
- `vault_address`: the OpenBao that the stack configures.

## Target guard

The stack applies only to kore-nonprod. It reads `sys/config/state/sanitized` through the same client that writes, and it refuses any OpenBao whose reported cluster name is not `kore-nonprod`, or that reports no name or no data. Each policy and role waits for that read. The read runs again at each apply, because the gate `terraform_data.apply_gate` is replaced on every plan. The wiring of the nonprod server config is the issue titled [Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag](https://github.com/corekraft/kore/issues/6645).

## Tests

`tofu test` runs with mock providers. The tests in `tests/` check the rendered policy text of each role, the role settings, the removal of a suborg, the name rules, and the target guard. The removal tests check that the removal policy deletes only the metadata of its suborg and grants no read, and that its role accepts only the audience `openbao-real-values`. The credentials tests check that the credentials policy grants no read, and that its role accepts only the audience `openbao-real-values`. The worker tests check that a grant path without the prefix `made-up-` gets no policy path, and that no worker policy names another suborg. The text tests do not run OpenBao, so a live refusal of such a path is not tested here. The guard tests check that a target reporting `kore-nonprod` applies, and that every other target is refused.

Nothing applies this stack. No flag turns it on, and no command runs against a cluster. Before any apply, these items stay open:

- The namespace of the secrets API is set here, but the chart does not name it. No test compares it with the release.
- The token reviewer mode of the auth method is not set. [Switch platform-secrets to OpenBao on vps](https://github.com/corekraft/kore/issues/1595) decides it.
