---
status: accepted
summary: Local's OpenBao takes the nonprod memory-only seal form, its static seal key is made on the node by a script outside the repository that no step prints, and local keeps sops with age until the openbao flag is on.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0455: kore-local runs OpenBao behind the openbao flag, with its static seal key made on the node

Source: [`infra/plans/9-k3d-local-cluster.md` § Step 1](../../../../infra/plans/9-k3d-local-cluster.md#step-1-decide-the-mapping)

Refines: [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) and [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)

## Context

Local runs the same OpenBao chart as nonprod, so a local run tests the nonprod form before nonprod uses it. The two records named above say that local keeps sops with age, and the second names only the vps static seal key as an exception to no plaintext on disk. This record changes both sentences for local.

## Decision

- The `openbao`, `openbao-operator-login` and `secrets-api` flags apply to local. Each stays false in every overlay.
- Local's OpenBao takes the memory-only seal file that nonprod takes, with the key id `kore-memory-static-seal-1`. Its server configuration names the cluster `kore-local` and an audit file device with no description, and it holds no Secret reference.
- The static seal key of local is made on the node by a script outside this repository. No step prints it, and it is never written to git.
- Local keeps sops with age for application secrets until the `openbao` flag is on.

## Consequences

- With the flags off, local renders the same OpenBao values as before.
- Local's OpenBao chart renders the nonprod form, so a later live proof on local tests the same values as nonprod.
- No change to a local cluster follows from this record. Turning a flag on needs its own proof.
