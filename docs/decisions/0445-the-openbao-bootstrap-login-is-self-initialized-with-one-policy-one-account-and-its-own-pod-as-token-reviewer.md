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
- **The login token is short-lived and holds no root token.** The role gives the token the policy `bootstrap` only, with no default policy. Its TTL and maximum TTL are 900 seconds, so the token cannot be renewed past that.
- **The policy ends 8 hours after self-initialization.** The policy `bootstrap` is written with `ttl = "8h"`. OpenBao removes it at that time without any other step.
- **The mount has no removal step yet.** This branch holds no step that removes the `bootstrap` mount. Until one exists, the mount stays after its policy is gone, and the role and the login stay in OpenBao's configuration.

## Consequences

- The Decision sentence of [the kore-suborgs role and its templated policy are OpenTofu's, as the fallback of 0167](0212-the-kore-suborgs-role-and-its-templated-policy-are-opentofu-s-as-the-fallback-of-0167.md) no longer holds. Self-initialization now writes the mount, its configuration, the policy and the role of the bootstrap login. It still writes no kore-suborgs role and no kore-suborgs policy.
- While the policy `bootstrap` lives, a login with the bootstrap account counts as an administrator login, because the login writes the content of the named policies.
- The reviewer choice applies to the kore-nonprod layers on this branch. The vps, common and local layers are not changed by this record.
- This record is proposed until a proof run shows that OpenBao reads the cluster's certificate authority and its reviewer token from its own pod with this configuration. The proof is pending.
- Until the mount has a removal step, the login stays available after its policy expires.
