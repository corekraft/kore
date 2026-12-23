# openbao-vault

This is the pinned OpenTofu `vault` config for OpenBao. It owns the `secret/` KV version 2 mount, the Kubernetes auth method and its backend config, the `kore-suborgs` policy and the `kore-suborgs` role. [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](../../../../docs/domains/secrets/decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md) sets this scope.

The policy gives a caller one read path. The path lies below the namespace of the caller's ServiceAccount: `secret/data/<namespace>/*`. A caller in the preview namespace `<suborg>--preview` reads only below that namespace. A suborg name cannot contain `--`. So no preview namespace is the namespace of another suborg.

Nothing applies this stack. No flag turns it on, and no command runs against a cluster. Before any apply, these items stay open:

- The token reviewer mode of the auth method is not set. [Switch platform-secrets to OpenBao on vps](https://github.com/corekraft/kore/issues/1595) decides it. This stack sets only the host and the CA.
- The live proof conflicts with this policy. The proof on main, in `tools/kore/src/platform/suborg-openbao-proof.live.ts`, reads `<suborg>/proof` from the namespace `kore-suborg-<name>`. This policy gives read only below the caller's own namespace, `secret/data/kore-suborg-<name>/*`, so that read is refused. Either the proof or the policy changes before any apply.
- Import the `secret/` mount only when `bao secrets list` shows it. Otherwise the first apply creates it.
- The target gate refuses any OpenBao whose reported cluster name is not `kore-nonprod`, and any OpenBao that reports no name or no data. It reads `sys/config/state/sanitized` through an ephemeral `vault_generic_secret` with the same client that writes. Each of the five objects depends on that read, so a refused target receives no write. Only the nonprod server config sets the name, and it must be merged before the first start of the nonprod OpenBao, because an OpenBao that started earlier can keep its old name. [Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag](https://github.com/corekraft/kore/issues/6645) owns that config. Until it merges, every apply refuses.
- A saved plan meets the same gate. An ephemeral resource opens again at apply, so a saved plan that writes to a target whose name changed after planning stops before its first write.
- A plan check must show no delete and no replace of the five objects. `prevent_destroy` makes such a plan fail, and the failure must be read, not skipped.
- The second plan after the first apply must be empty. The name is read at each plan, so a wrong name fails that plan. Nothing has checked this against a live OpenBao yet, because no command runs against a cluster before the owner's go.

The stack's offline tests render the policy and the role, and they refuse a target that reports another name, no name, or no data. They run against a fake OpenBao on 127.0.0.1, because an ephemeral resource cannot be mocked in this OpenTofu version. They land with the stack's spec, which starts that fake server, so nothing runs them before both land.
