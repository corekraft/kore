---
status: proposed
summary: The secrets store root key has two copies, one in Cloudflare KV and one in the owner's keychain, and a read-only KV token replaces the OpenBao static seal key as the recorded exception to no plaintext on disk.
date: 2026-12-17
last-verified: 2026-12-27
---

# ADR 0299: The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception

Source: [Decide the secrets store root key: a cloud copy in Cloudflare KV and a local copy in the owner's keychain](https://github.com/corekraft/kore/issues/5703).
The owner decided it on 2026-12-17.

Supersedes: [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)

It also refines the rule "secrets live only in the secrets store" in [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md).

## Status

Proposed on 2026-12-17, from [Decide the secrets store root key: a cloud copy in Cloudflare KV and a local copy in the owner's keychain](https://github.com/corekraft/kore/issues/5703).

The owner accepts this record. When the owner accepts it:

- This record becomes accepted.
- [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) becomes superseded by this record.
- The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) names this record as its recorded exception.
- The secrets charter, [CHARTER.md](../CHARTER.md), and the secrets capabilities, [CAPABILITIES.md](../CAPABILITIES.md), name this decision.

This record does not change the principle, the charter or the capabilities now. They change only after the owner accepts this record.

## Context

The root key unlocks the secrets store. It is the only key that can exist outside the store. The other recorded exception is [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md). This record does not change it.

Today the OpenBao static seal key is a root-only plaintext file on the host.
[The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) records this.

Cloudflare KV is a key-value store. It is not a key management service. It returns the key itself, so the host holds the plaintext key in memory after it reads the key. OpenBao has no Cloudflare seal type. The host therefore gives the key to OpenBao through a memory-only file at boot.

The host needs a Cloudflare token to read KV. That token is a value outside the store. This record makes it the recorded exception in place of the seal key.

The Cloudflare account already exists. This record adds no new spend.

## Decision

- **Two copies of the root key.**
  - **The cloud copy** is one value in one Cloudflare KV namespace. The owner makes the namespace in the existing Cloudflare account. This copy is the off-box copy that the superseded record asks the owner to hold.
    - Who can read it: the host, through the read token, and the owner, through the Cloudflare account. No agent and no workload reads it.
    - How it rotates: the owner writes the new root key over the old value by hand.
  - **The keychain copy** is the same root key, in the keychain of the owner's Mac. It is for recovery.
    - Who can read it: the owner only. No agent reads, moves or prints it.
    - How it rotates: the owner writes the same new root key to the keychain on the same day as the cloud copy. Both copies must hold the same value.
- **The read token.** The token is a Cloudflare token with read rights on that one KV namespace only. It has no write right and no right on any other namespace.
  - It sits in one root-only file on the host, with mode 0400.
  - It never sits in git, a Helm chart, a log or a report.
  - The owner rotates and revokes the token once a year. The owner rotates by hand. The owner makes a new token, places it in the root-only file, and then revokes the old token. The owner does the same at once on a suspected exposure.
  - The token is the recorded exception, in place of the OpenBao static seal key.
- **One root key for each environment.** kore-nonprod has its own root key. That key is never the root key of prod. Each environment also has its own KV namespace and its own read token. So the read token of kore-nonprod cannot read the root key of prod.
- **The key in memory only.** At boot, the host reads the root key from the KV namespace with the read token. It writes the key to a memory-only file, a file on a tmpfs. OpenBao reads the key from that file to unseal. After OpenBao unseals, the host deletes the file. On kore-nonprod the key may still stay in the host's memory until the host restarts, under the memory allowance below. The root key never rests on disk.
- **How a rebuilt host gets the key.** The owner places the read token in the root-only file on the rebuilt host. The host then reads the root key from the KV namespace at boot, as described above. If the host cannot read the KV copy, the owner hands the keychain copy to the host by hand, in the same memory-only way. No agent takes part in either path.
- **Limit.** Whoever holds the read token can read the root key from KV. A compromise of the host reads the token, and so the root key. The exception protects against a stolen data volume or a stolen snapshot, as the seal key did. It gives no protection against a host compromise. The key no longer sits on disk, so a leaked key file on disk is no longer a risk.
- **The count of exceptions does not change.** The rule "secrets live only in the secrets store" keeps two recorded exceptions. The read token replaces the OpenBao static seal key as one of them. The k3s on-disk Secrets key is the other.
- **The memory allowance on kore-nonprod.** The owner answered this question on 2026-12-28. On kore-nonprod, the key file may stay in the memory of the host until the host restarts. This holds only while the store holds made-up values. It holds for no other environment: prod and each other environment have no such allowance.

## Consequences

- The root-only seal key file on the host's root filesystem stops to exist after the cut-over to the KV copy. The cut-over is a later change. This record does not make it.
- The rule "secrets live only in the secrets store" keeps two recorded exceptions. Any other plaintext secret on disk is still a violation.
- The principle, the charter, the capabilities and any other text that names the superseded record change after the owner accepts this record. This record does not change them now.
- This record changes no code, no flag, no chart and no cluster.
- The cloud copy is the off-box copy of the root key. Its snapshot schedule and drill belong to the backup decision.
- This record does not decide the OpenBao recovery keys that the superseded record issues at first start. No owner decision covers them yet.
- Boot now needs Cloudflare KV to be reachable. This record does not decide how the host unseals when KV is down. The owner handles that case by hand.
- This record does not decide how a restart of OpenBao without a host reboot gets the root key.
- This record does not decide which component manages the root-only token file, the boot read and the memory-only file. The owner places the token by hand, as the owner steps say.
- No check detects that the two copies of the root key differ. No owner step covers such a check yet.
- This record does not compare alternatives. The owner chose the two copies on 2026-12-17.
- The owner steps below run once for each environment, with a new root key each time.

## Owner steps

The owner does these steps by hand. The list reaches the owner after the owner accepts this record. No agent reads, moves or prints a key.

1. Make the KV namespace in the existing Cloudflare account. Write the root key into it as one value.
2. Make the read token. Limit it to read rights on that one KV namespace. Place it in the root-only file on the host, with mode 0400.
3. Make the keychain copy. Store the same root key in the keychain of the owner's Mac.
