---
summary: Put the OpenBao seal key file again after a start of the host, under the memory-only seal, and check that the store reports that it is not sealed.
last-verified: 2026-12-28
---

# Runbook: put the seal key again after a host start

With the memory-only seal, the store stays sealed after a start of the host. This is right and known. Read [The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception](../decisions/0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md) first.

## Steps

1. Put the key file again under `/run/kore/openbao`. The file has mode 0400, owner 100 and group 1000.
2. Check that the store reports that it is not sealed.

## Rules

- Never print the key or its content.
