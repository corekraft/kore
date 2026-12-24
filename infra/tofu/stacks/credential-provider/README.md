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
  name at `sys/config/state/sanitized` through the vault provider's own client.
  The writes use the same client, so the name read is the name of the target
  that the writes reach. The stack refuses any other name, and it refuses a
  target that reports no name.
- The name read runs at apply, not at plan. A gate resource replaces on every
  plan (`triggers_replace = uuid()`), so its id is unknown at plan, and the read
  depends on the gate. A saved plan that names one target cannot apply to
  another: the apply reads the name again first. An update in place would keep
  the read in the plan, which is why the gate replaces instead.
- `vault_address` has no default. The stack does not read `VAULT_ADDR`. The
  address does not identify the target. The name that the target reports does.
- `apply.sh` clears `VAULT_AGENT_ADDR` and the other `VAULT_` connection
  variables before a run. The name check covers them, because the client
  carries them.
- The policy and the role carry `prevent_destroy`. A `tofu destroy` refuses
  both resources. Revoke goes through apply, as described below.
- Prod has no approval for this role. The refusal message says what to set.
- Only the nonprod server config sets the name `kore-nonprod`. Git sets it on no
  other OpenBao. Until the owner of that config merges it, the stack refuses every
  target, and it refuses the real kore-nonprod too.
- The owner of the nonprod server config merges it before the first start of the
  nonprod OpenBao. An OpenBao that started earlier can keep its old name, so setting the
  name later does not help. The wiring of that config is issue
  [Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag](https://github.com/corekraft/kore/issues/6645).
- No prod, vps or common values file sets the name. The spec fails if one does.

## What the guard does not stop

- **A false name.** The guard trusts the name that the target reports. It does
  not check the TLS identity of the target. A client setting that trusts another
  certificate authority can point the stack at a server that claims the name.
- **An edit of the stack.** Anyone who edits `main.tf` can remove the gate, the
  name check or `prevent_destroy`. Review of the change must catch that edit.
- **A plan.** `tofu plan` does not reach the name check, because the read runs at
  apply. A plan shows the change for any target. Only the apply refuses a wrong
  target.
- **A missing nonprod config.** Until the nonprod server config sets the name,
  the stack refuses every target, including the real kore-nonprod. The guard does
  not make that config. Issue
  [Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag](https://github.com/corekraft/kore/issues/6645)
  owns it.
- **A policy that someone changes outside this stack.** The stack reads nothing
  from OpenBao except the name. It does not detect a policy edited by hand.

## The reach of the role

- The role reads each listed suborg, and each grant name directly below it:
  `secret/data/kore-workers/<suborg>/<grant-name>`. It reads nothing else, and it
  writes nothing.
- The separation between suborgs, and between grants, rests on the check of the
  worker record in Grants. OpenBao does not separate them.

## Revoke

- To revoke one suborg, remove it from `kore-nonprod.tfvars`, merge the change,
  and apply from the head of main. Its read path goes. A token with the policy
  gets permission denied for that suborg on its next read.
- To revoke all suborgs, set the list in `kore-nonprod.tfvars` to `[]`, merge
  the change, and apply from the head of main. The policy becomes one deny rule
  below `kore-workers`. Every read gets permission denied.
- To restore, put the suborg back in `kore-nonprod.tfvars`, merge the change,
  and apply from the head of main.

## The policy and the role

- **The policy.** `policy.hcl.tftpl` renders one path for each suborg in
  `suborgs`, `secret/data/kore-workers/<suborg>/+`, with the read capability
  only. The list has no default, so a run that leaves it out refuses. An empty
  list renders one deny rule, so OpenBao accepts the policy. Each suborg must be
  one DNS label, so no wildcard reaches a path.
- **The role.** The role binds the ServiceAccount `credential-provider` in the
  namespace `kore-credential-provider`, with the audience `openbao`. Its tokens
  live 60 seconds, work for one use and carry no default policy.
- **The names.** `main.tf` fixes the names. The policy and the role are
  `kore-credential-provider`. The auth method is `kubernetes`. The stack has
  three variables, `vault_address`, `suborgs` and `operator_token`, and no other
  input sets a name.

OpenTofu owns the policy and the role. The stack holds no credential. The
operator token that applies it is short-lived. It goes only through stdin.

The stack declares no backend. `tofu validate` runs offline in CI
(`mise run validate-tofu`). A person runs `apply.sh`, as described in Apply.
Only a person holds the recovery shares that make the operator token. Read
[The kore-suborgs role and its templated policy are OpenTofu's](https://github.com/corekraft/kore/blob/main/docs/decisions/0212-the-kore-suborgs-role-and-its-templated-policy-are-opentofu-s-as-the-fallback-of-0167.md).

## Apply

1. Run `git fetch origin`, then `git switch --detach origin/main`. The apply
   runs only from the head of main.
2. Check that `kore-nonprod.tfvars` holds the suborg list that you intend. The
   list lives in git and must equal the head of main, so a change to it goes
   through a merged pull request.
3. Run `./apply.sh --suborgs kore-nonprod.tfvars --vault-address <address of the OpenBao of kore-nonprod>`.
4. Type the operator token at the prompt. The script reads it from stdin only.
5. Read the plan. Type `yes` to apply it. Nothing changes until you type `yes`.
