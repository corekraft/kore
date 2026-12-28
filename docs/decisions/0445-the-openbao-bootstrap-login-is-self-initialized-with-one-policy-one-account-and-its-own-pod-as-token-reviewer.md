---
status: proposed
scope: platform
summary: The OpenBao bootstrap login is written by self-initialization, with one Kubernetes-auth mount, one account, one policy that ends 8 hours after it is written and no root token; OpenBao reviews each login token with its own pod account, and no client account gets the auth-delegator role.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0445: the OpenBao bootstrap login is self-initialized with one policy and one account, and OpenBao reviews its tokens with its own pod account

Source: [Draft Product Map](../../infra/plans/18-product-lanes.md#draft-product-map), the Secrets row of the product map, which names the OpenBao access of each suborg.

Corrects: the first sentence of the Decision of [the kore-suborgs role and its templated policy are OpenTofu's, as the fallback of 0167](0212-the-kore-suborgs-role-and-its-templated-policy-are-opentofu-s-as-the-fallback-of-0167.md). That Decision says: "Self-initialization keeps the audit device and the seal, and does not gain any role or policy." This record replaces that sentence for the bootstrap login only. The kore-suborgs role and its templated policy stay OpenTofu's.

## Context

The nonprod environment needs one way to reach a freshly started OpenBao before OpenTofu has written its roles. The owner limits that way to a bootstrap login. Its policy and its account are the smallest that can write the OpenTofu roles, and it uses no root token.

The first start is the only time self-initialization runs. The bootstrap login is written then, in the same stanzas as the audit device, so OpenBao holds it from its first run.

## Decision

- **The audit device is written first.** The server configuration holds an `audit "file"` stanza before any `initialize` block. OpenBao 2.7.3 refuses the `initialize "audit"` form, so the stanza is the only form that writes the audit device at start.
- **The mount is `bootstrap`, of type `kubernetes`.** Its configuration sets `kubernetes_host` to `https://kubernetes.default.svc` and nothing else. OpenBao then reads the cluster's certificate authority and its reviewer token from its own pod. `disable_local_ca_jwt` is left unset, and no `token_reviewer_jwt` is set.
- **OpenBao reviews each login token with its own pod account.** The chart's `server.authDelegator.enabled` is true, so the chart binds only the OpenBao pod's own service account to the `system:auth-delegator` cluster role. No client account gets that role. The bootstrap login's client account is not bound to it.
- **One account can log in.** The role `bootstrap` binds the ServiceAccount `openbao-bootstrap` in the namespace `openbao`, for the audience `openbao-bootstrap`. The ServiceAccount is not created by this record; the local bootstrap code that creates it is a later change, not part of this branch.
- **The login token is short-lived and holds no root token.** The role gives the token the policy `bootstrap` only, with no default policy. Its TTL and maximum TTL are 900 seconds, so the token cannot be renewed past that. The role sets no batch token type, because disabling a mount revokes its service tokens but not its batch tokens.
- **The policy has no effect 8 hours after self-initialization.** The policy `bootstrap` is written with `ttl = "8h"`. After 8 hours it has no effect, and OpenBao deletes its name at the first read after that. The list of policy names still shows the name until that read. This rests on the source of OpenBao 2.7.3, not on a live read: a `ttl` sets the end time at `internal/vault/logical_system.go:2658`, and `internal/vault/policy/policy_store.go:470` deletes an ended policy when it is read. When the OpenBao pin moves, a person looks at these lines again.
- **The policy grants the login no delete right.** The login removes the mount only. No step deletes the policy, because the policy ends by its own ttl.
- **The login removes the mount while its policy lives, and proves it with reads before and after the disable.** The removal logs in, then reads `sys/config/state/sanitized` with the old token, which must answer. A refusal there stops the step before the disable. It then disables the mount with the login token. After the disable it reads `sys/config/state/sanitized` with the old token again, which must be refused with 403 `permission denied`, and reads the seal, which must answer. The policy of this role sets `token_no_default_policy`, so `bao token lookup` cannot prove the removal: a live token gets the same 403 from it. Last, it sends the same login again with the same service account token, which must get 403 `permission denied`. A disable answer of success is never the proof, because a disable of a missing mount also answers success. Any other answer, including no answer, a network fault, a sealed store or a 5xx answer, ends the step red. OpenBao answers a login on a missing or disabled mount with 403, the same as a wrong role or token (`internal/vault/request_handling.go:283` and `LoginPath` in `internal/vault/routing/router.go`). Disabling a mount revokes its tokens (`internal/vault/auth.go:268`, `internal/vault/expiration.go:1670` and `internal/vault/expiration.go:1989-1996`); a batch token is not revoked that way, so the role sets no batch token type.
- **A first login answered 403 is the normal state after a good setup.** It does not end the step red, and it never says the mount is removed. An earlier run may have removed the mount, or the login does not work, and this step cannot tell which. The step then checks the setup with an ordinary login as the role `kore-credential-provider`, the bound service account `credential-provider` in the namespace `kore-credential-provider` with the audience `openbao`. When that login works, the step ends green and names both readings. When it fails, the step ends red and names the recovery share way.

## Consequences

- The Decision sentence of [the kore-suborgs role and its templated policy are OpenTofu's, as the fallback of 0167](0212-the-kore-suborgs-role-and-its-templated-policy-are-opentofu-s-as-the-fallback-of-0167.md) no longer holds. Self-initialization now writes the mount, its configuration, the policy and the role of the bootstrap login. It still writes no kore-suborgs role and no kore-suborgs policy.
- While the policy `bootstrap` lives, a login with the bootstrap account counts as an administrator login, because the login writes the content of the named policies.
- The reviewer choice applies to the kore-nonprod layers on this branch. The vps, common and local layers are not changed by this record.
- kore-local runs OpenBao for this proof, although [Application secrets come from OpenBao behind the platform secrets contract, one path per suborg](../domains/secrets/decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) says that local keeps sops.
- This record is proposed until a proof run shows that OpenBao reads the cluster's certificate authority and its reviewer token from its own pod with this configuration. The proof is pending.
- A killed run can stop after `open` and before the apply, or between the disable and the deletion of the account. `platform up` then says that the setup is still open and names the commands; it removes nothing. `pause` or `close` finishes the run. After the policy has no effect, the login cannot remove the mount, and the owner removes it by the recovery share way in [the runbook](../domains/secrets/runbooks/set-up-openbao-after-the-bootstrap-policy-expires.md).
