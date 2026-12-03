---
status: proposed
scope: platform
summary: The kore-suborgs Kubernetes-auth role and its one templated policy are owned by the pinned OpenTofu vault provider, the fallback ADR 0167 names, not by OpenBao's self-initialization; the operator token is short-lived, streamed through stdin and revoked after each run; the suborg-reader ServiceAccount belongs to the suborg composition; and the design is proven by a live run after the suborg composition merges.
date: 2026-11-28
last-verified: 2026-12-03
---

# ADR 0212: the kore-suborgs role and its templated policy are OpenTofu's, as the fallback of 0167

Source: [issue #1594](https://github.com/corekraft/kore/issues/1594), the owner's decision of 2026-11-28 on how a new suborg gets its OpenBao access, which overrides the issue body. Its proof is [`suborg-openbao.live.spec.ts`](../../tools/kore/src/platform/suborg-openbao.live.spec.ts), and its report is [`docs/proofs/1594-suborg-openbao.md`](../proofs/1594-suborg-openbao.md).

Refines: [ADR 0167](../domains/secrets/decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) (the open question on how a new suborg gets its OpenBao role and policy, with no human approval). Builds on [ADR 0183](../domains/secrets/decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md) (each suborg's store reads its own source namespace until OpenBao replaces the kubernetes provider).

## Context

ADR 0167 asks how a new suborg gets its OpenBao access with no human approval. Its recommendation is one Kubernetes-auth role, `kore-suborgs`, and one templated policy: each suborg's store authenticates with a `suborg-reader` ServiceAccount in its own namespace, and the policy limits the caller to the path named after its own namespace. That recommendation keeps OpenBao configuration to one role and one policy, so no suborg needs an OpenBao change.

OpenBao's self-initialization runs once, on the first start. It enables only the audit device (the `initialize` block of the vps OpenBao values), so an OpenBao that is already initialised cannot receive the role or the policy from it. ADR 0167 said self-initialization stays the only owner of OpenBao configuration, and that case cannot be met, so the owner has to name another owner. Issue #1594 proves at the pinned versions whether the templated design holds, and it is pending a live run that happens after #1595 (the owner decision, 2026-11-28).

## Decision

- **OpenTofu owns the role and the templated policy.** The `kore-suborgs` Kubernetes-auth role and its one templated policy are owned by the pinned OpenTofu `vault` provider, which is ADR 0167's fallback. They live in the repository as OpenTofu config. The config itself belongs to [#1595](https://github.com/corekraft/kore/issues/1595), not to this ADR or to #1594. Self-initialization keeps the audit device and the seal, and does not gain any role or policy.
- **The reader is a ServiceAccount, owned by the suborg composition.** Each suborg's `suborg-reader` ServiceAccount lives in its own namespace and is created by the suborg composition in #1595. Neither this ADR nor #1594 creates it.
- **The operator token is short-lived and never stored.** A person makes it with `bao operator generate-root` from the recovery shares. It is streamed through stdin to the OpenTofu apply and to the live spec, never written to disk, never passed in an environment variable or in argv, and revoked after the run. Each run without the token fails closed and names the gap.
- **The design is proven after #1595 merges.** #1595 composes the suborgs and the OpenTofu config that this ADR gives it. The live spec in #1594 then tests the templated design against the pinned OpenBao and External Secrets, on a throwaway copy with a third suborg added. Its claims are pending until a live run records them, and a failed claim changes this decision; see the report.

## Consequences

- A new suborg needs no OpenBao change if the proof passes: the composition creates its namespace, its reader and its store, and the one role and policy already cover it. If the proof refutes the templated policy, the fallback is an OpenTofu role and policy per suborg, and this ADR is superseded by one that says so.
- OpenBao's configuration becomes OpenTofu state, so its state's backend and its locking belong to #1595. The state must never contain the operator token.
- Each live run needs a fresh recovery-share ceremony. The shares are the owner's, as ADR 0168 already states for the seal.
- **The KV v2 mount and the auth method have an owner.** Self-initialization does not enable the KV v2 mount at `secret/` or the Kubernetes auth method, and the owner's 2026-11-28 decision named only the role and the templated policy. The owner's answer of 2026-12-02 on [#2624](https://github.com/corekraft/kore/issues/2624) gives both to the pinned OpenTofu `vault` config, as [ADR 0207](../domains/secrets/decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md) records. The live spec's preflight names both as missing until #1595 composes them.
- The proof and this ADR cover the suborg's read path only. Sibling services in one suborg still share a namespace, as ADR 0167 states.
