---
status: accepted
summary: The secrets store root key has two copies, one in Cloudflare KV and one in the owner's keychain, and a read-only KV token replaces the OpenBao static seal key as the recorded exception to no plaintext on disk.
date: 2026-12-17
last-verified: 2026-12-29
---

# ADR 0299: The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception

Source: [Decide the secrets store root key: a cloud copy in Cloudflare KV and a local copy in the owner's keychain](https://github.com/corekraft/kore/issues/5703).
The owner decided it on 2026-12-17.

Supersedes: [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md). It becomes superseded only when the boot step is live. That boot step is [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621). The static seal key record holds until then, because OpenBao reads the static seal key file until then. Only then does the read token take the place of the seal key. Until then, the list names both exceptions.

It also refines the rule "secrets live only in the secrets store" in [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md).

## Status

Proposed on 2026-12-17, from [Decide the secrets store root key: a cloud copy in Cloudflare KV and a local copy in the owner's keychain](https://github.com/corekraft/kore/issues/5703).

The owner decided it on 2026-12-17. The decision is [Decide the secrets store root key: a cloud copy in Cloudflare KV and a local copy in the owner's keychain](https://github.com/corekraft/kore/issues/5703).

On 2026-12-29 the owner answered "Yes" to "the two secrets questions". The owner-main session recorded this answer and mapped it to the four points below. The owner did not name the four points. The status is `accepted` from that date. The four points are:

- a read-only token in a root-only file on each server
- own key and token for each environment
- yearly change by hand
- key copy in the memory of the store

The [comment that holds the answer](https://github.com/corekraft/kore/pull/9724#issuecomment-8251086468) records the answer.

- [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) holds until the boot step is live. That boot step is [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621). It becomes superseded only then, and the read token takes the place of the seal key.
- The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) names this record as its recorded exception.
- The secrets charter, [CHARTER.md](../CHARTER.md), and the secrets capabilities, [CAPABILITIES.md](../CAPABILITIES.md), name this decision.

## Context

The root key is the key that unlocks the secrets store. The k3s on-disk Secrets key is a separate exception. [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md) records it. This record does not change it.

Today the OpenBao static seal key is a root-only plaintext file on the host.
[The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) records this.

Cloudflare KV is a key-value store. It is not a key management service. It returns the key itself, so the host holds the plaintext key in memory after it reads the key. OpenBao has no Cloudflare seal type. The host therefore gives the key to OpenBao through a memory-only file at boot.

The host needs a Cloudflare token to read KV. That token is a value outside the store. This record makes it the recorded exception in place of the seal key.

The Cloudflare account already exists. This record adds no new spend.

## Decision

The [Status section above](#status) records the four points that owner-main mapped to the answer of the owner. The list below sets out the points.

- **Two copies of the root key.**
  - **The cloud copy** is one value in one Cloudflare KV namespace. The owner makes the namespace in the existing Cloudflare account. This copy is the off-box copy that the superseded record asks the owner to hold.
    - Who can read it: the host, through the read token, and the owner, through the Cloudflare account. No agent and no workload reads it.
    - How it rotates: the owner writes the new root key over the old value by hand.
  - **The keychain copy** is the same root key, in the keychain of the owner's Mac. It is for recovery.
    - Who can read it: the owner only. No agent reads, moves or prints it.
    - How it rotates: the owner writes the same new root key to the keychain on the same day as the cloud copy. Both copies must hold the same value.
- **The read token.** The token is a Cloudflare token with read rights on that one KV namespace only. It has no write right and no right on any other namespace.
  - It is a read-only token. It sits in one root-only file on each server, with mode 0400.
  - It never sits in git, a Helm chart, a log or a report.
  - The owner rotates and revokes the token once a year. The owner rotates by hand. The owner makes a new token, places it in the root-only file, and then revokes the old token. The owner does the same at once on a suspected exposure.
  - The token is the recorded exception, in place of the OpenBao static seal key.
- **Own key and token for each environment.** kore-nonprod has its own root key. That key is never the root key of prod. Each environment also has its own KV namespace and its own read token. So the read token of kore-nonprod cannot read the root key of prod.
- **Key copy in the memory of the store.** At boot, the host reads the root key from the KV namespace with the read token. It writes the key to a memory-only file, a file on a tmpfs. OpenBao reads the key from that file to unseal. After OpenBao unseals, the host deletes the file.

  No exception allows a root key in swap. The boot step must refuse to read the root key on a host of kore-nonprod or kore-prod whose swap is on and not encrypted. The refusal is part of the boot step and has its own test.
  - The gate forbids a real secret value. The team completes [Turn off or encrypt the swap of kore-epyc before a real secret value enters a store](https://github.com/corekraft/kore/issues/9731) first. Until the swap fix is in place, no root key, no read token and no boot step run on kore-epyc, for kore-nonprod and kore-prod. Tests on kore-local with a made-up key stay allowed.
- **How a rebuilt host gets the key.** The owner places the read token in the root-only file on the rebuilt host. The host then reads the root key from the KV namespace at boot, as described above. If the host cannot read the KV copy, the owner hands the keychain copy to the host by hand, in the same memory-only way. No agent takes part in either path.
- **Limit.** Whoever holds the read token can read the root key from KV. A compromise of the host reads the token, and so the root key. The exception protects against a stolen data volume or a stolen snapshot, as the seal key did. It gives no protection against a host compromise.
  - After the cut-over the key no longer sits on disk. A leaked key file on disk is then no longer a risk.
  - **Known limit: swap.** The memory that holds the root key can reach the disk through swap. The boot step refuses such a host, as stated above. The swap fix is [Turn off or encrypt the swap of kore-epyc before a real secret value enters a store](https://github.com/corekraft/kore/issues/9731).
- **Gate.** No real secret value goes into kore-nonprod or kore-prod. The swap fix, [Turn off or encrypt the swap of kore-epyc before a real secret value enters a store](https://github.com/corekraft/kore/issues/9731), must be in place first.

  Until the swap fix is in place, no root key, no read token and no boot step run on kore-epyc. The same rule holds for each other host of kore-nonprod or kore-prod while its swap is on and not encrypted. Tests on kore-local with a made-up key stay allowed.
- **The exceptions in the list change only when the boot step is live.** Until the boot step is live, the list names both exceptions. That boot step is [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621). They are [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) and [`The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception`](0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md). The static seal key record becomes superseded only then, and the read token takes the place of the seal key. The rule "secrets live only in the secrets store" gives the read token the place of the seal key, and no other exception changes.

## Consequences

- The root-only seal key file on the host's root filesystem stops to exist after the cut-over to the KV copy. The cut-over is a later change. This record does not make it.
- Until the boot step is live, the list names both exceptions. That boot step is [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621). They are [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) and [`The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception`](0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md). The static seal key record becomes superseded only then, and the read token takes the place of the seal key. Any other plaintext secret on disk is still a violation.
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

The owner does these steps by hand. No agent reads, moves or prints a key.

1. Make the KV namespace in the existing Cloudflare account. Write the root key into it as one value.
2. Make the read token. Limit it to read rights on that one KV namespace. Place it in the root-only file on the host, with mode 0400.
3. Make the keychain copy. Store the same root key in the keychain of the owner's Mac.

## Refinement, 2027-01-01: the key stays in pod memory, and the swap check of a virtual machine does not see its host

- The OpenBao server runs as user 100, and the memory-only file of the host belongs to root. So the server cannot read that file. An init container must copy the root key into a memory-only volume of the pod, as the init container `place-seal-key` does on kore-vps today.
- The copy in the pod stays until the pod goes away. The host deletes only its own file. This is the third place that holds the key in memory, beside the host file and the server process. It is part of the point "key copy in the memory of the store".
- A container that starts again in the same pod still finds the key. A new pod does not, because the host has removed the file. [Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621) must cover that case. Until then the store stays sealed after a new pod.
- The values file `infra/environments/common/values/openbao-memory-seal.yaml` has no such init container yet. The `openbao` flag stays off in kore-nonprod and kore-prod until it has one.
- The swap check of the boot step sees only the swap of the virtual machine. It does not see the swap of the host kore-epyc. So a pass of that check does not open the gate above. Only [Turn off or encrypt the swap of kore-epyc before a real secret value enters a store](https://github.com/corekraft/kore/issues/9731) opens it.
