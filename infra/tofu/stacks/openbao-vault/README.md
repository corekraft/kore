# openbao-vault

This is the pinned OpenTofu `vault` config for OpenBao. It owns the `secret/` KV version 2 mount, the Kubernetes auth method and its backend config, the `kore-suborgs` policy and the `kore-suborgs` role. [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](../../../../docs/domains/secrets/decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md) sets this scope.

The policy gives a caller one read path. The path lies below the namespace of the caller's ServiceAccount: `secret/data/<namespace>/*`. A caller in the preview namespace `<suborg>--preview` reads only below that namespace. A suborg name cannot contain `--`. So no preview namespace is the namespace of another suborg.

Nothing applies this stack. No flag turns it on, and no command runs against a cluster. Before any apply, these items stay open:

- The token reviewer mode of the auth method is not set. [Switch platform-secrets to OpenBao on vps](https://github.com/corekraft/kore/issues/1595) decides it. This stack sets only the host and the CA.
- The reader ServiceAccount sits in the suborg namespace. On main that namespace takes the name of its suborg, so the key form `<suborg>/<service>/<name>` holds.
- Import the `secret/` mount only when `bao secrets list` shows it. Otherwise the first apply creates it.
- The target gate refuses any OpenBao whose reported cluster name is not `kore-nonprod`, and it refuses an OpenBao that reports no name. The apply reads the name at `sys/config/state/sanitized` through the same client that writes, so a saved plan cannot apply to another target. Only the nonprod server config sets the name, and it must be merged before the first start of the nonprod OpenBao, because an OpenBao that started earlier can keep its old name. [Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag](https://github.com/corekraft/kore/issues/6645) owns that config. Until it merges, every apply refuses.
- A plan check must fail on any delete or replace of the five objects. Destroy refusal does not stop a replace.
- The second plan after the first apply shows only `terraform_data.apply_gate` to replace. The gate replaces on every plan, so the name is read at apply and not at plan.

The offline test `tofu test` renders the policy and the role under a mock provider, and it checks that the target gate refuses another name and no name. The spec `openbao-vault-stack.spec.ts` in the diagnostics folder reads the policy's paths for each caller namespace, and runs `tofu test` in CI.
