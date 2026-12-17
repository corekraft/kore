---
status: proposed
summary: An agent seals each application secret offline with the public certificate of the Sealed Secrets controller, and the sops file stays the recovery source for a rebuild.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0292: An agent seals an application secret offline with the controller certificate, and the sops file stays the recovery source

Source: [`infra/plans/24-undercurrent-cockpit.md` § Step 0](../../../../infra/plans/24-undercurrent-cockpit.md#step-0-research-and-decisions-done-first)

Builds on: [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), for the vps environment only.

Refines: [The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md)

## Context

[The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md) has owner-relay seal each secret by hand. It pipes `sops --decrypt` into `kubeseal`.

An application secret is a different case. An agent enters its value. The agent has no decrypt key and no cluster access. Owner-main chose that an agent seals the value offline. No person seals application secrets by hand.

This decision amends that ADR. It changes who seals application secrets and how. It does not change the two platform secrets that the ADR names.

## Decision

- An agent seals each application secret offline with the public certificate of the Sealed Secrets controller of the target environment. The agent needs no decrypt key and no cluster access.
- Each environment keeps its public certificate in git, under `infra/environments/<env>/`. A person or a step exports the certificate once, from the controller, and commits it. Each later seal reads the certificate from git.
- The sops file for the same value stays in git, encrypted to the age recipients of [`.sops.yaml`](../../../../.sops.yaml). It is the recovery source. A rebuilt cluster has a new controller key. Owner-relay seals each copy again from its sops file.
- This decision covers application secrets on nonprod and prod only. On vps, [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) still governs application secrets. OpenBao is not part of this change, and no environment changes its store.
- Owner-relay no longer seals application secrets by hand.
- Owner-relay still seals the backup write key and the DNS-01 token, as the ADR named above says. No other part of that ADR changes.
- The sops file stays the one source of each value. [One owner for the token source; rotation rolls consumers](0075-token-source-has-one-owner-and-rotation-rolls-consumers.md) holds.

## Why this fits the principle Secrets live only in the secrets store

Git holds only ciphertext. A SOPS file needs the age key before its value is readable. A SealedSecret needs the private key of the controller, and that key lives only in the cluster. So the value is readable only inside the cluster store.

[The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md) took the same position. It applies to the backup write key and the DNS-01 token. Owner-main confirmed that this position holds for application secrets.

One limit applies. A rebuild needs the SOPS source and the age key. The recovery text of [the Sealed Secrets decision](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md#consequences) names this.

## Consequences

- No behaviour changes in this decision. It changes no code, no chart and no environment file. The command that seals offline comes in a later change.
- A key renewal of the controller keeps its old key in the cluster, so older seals keep working. A key rotation needs a person to export the certificate again into git. That re-export is a recorded step.
- The agent path writes no plaintext to disk. The value goes from stdin into the seal and the encryption. It is never written to a file.
