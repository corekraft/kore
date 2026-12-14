# Secrets never touch disk or git in plaintext

Encrypt at rest, stream
plaintext through stdin only. The rule has two exceptions:

- the vps OpenBao static seal key. It is a root-only file on the root filesystem
  ([The OpenBao static seal key is a recorded exception to no plaintext on disk](../../domains/secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)).
- the k3s Secrets encryption key. It is a root-only file in the k3s data directory
  ([The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](../../domains/secrets/decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md)).

_Enforced: `secret-path`, `sops-plaintext`._

Part of the [Platform principles in `AGENTS.md`](../../../AGENTS.md).
