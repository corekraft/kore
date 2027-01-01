# Secrets live only in the secrets store

A secret is part of the application, like its image and its configuration.
The application release names each secret that it needs. Each secret has a
version ([Pin everything](pin-everything.md)). Each environment adds the
reference and version of each secret
([Deploy often from one trusted release](deploy-often-from-one-trusted-release.md)).

The secrets store holds every secret value in one place. The store encrypts
each value at rest. A secret value does not exist outside the store, in
plaintext or encrypted. This includes git, workstations, agent hosts, node
disks and CI runners. An encrypted backup of the store is part of the store.

The secrets store is an abstraction on an open standard
([Applications use open standards](open-standards.md)). OpenBao is one
implementation of the store. Kore runs OpenBao as a platform application, as
it runs Keycloak. Applications and Kore components use only the store, never
the implementation.

The platform injects each secret version that the environment names into the
runtime of that application. Only that application receives the value.

An application puts a new secret version into the store through a Kore API.
The value goes directly to the store. It does not go through the Kore
repository or through the repository of the application.

The one exception is the direct write of the sign-in test job, which a recorded exception allows ([The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](../../domains/secrets/decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md)).

A secret value never appears in output. This includes agent transcripts, pull
request evidence, logs, telemetry, errors and ledger files.

These rules apply to the platform components of Kore and to each application
that Kore hosts.

Only a key named by a recorded exception can exist outside the store. One kind
is a key that the platform needs before the store can serve. An example is the
key that unlocks the store. Another kind is a key that a recorded exception
allows on one host. Its decision names where the key is, who can read it and how it rotates. The recorded exceptions
are:

- [The OpenBao static seal key is a recorded exception to no plaintext on disk](../../domains/secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md). This exception holds until the boot step that replaces the static seal key is live ([Fill the OpenBao seal key file in memory at host boot from the Cloudflare KV copy](https://github.com/corekraft/kore/issues/6621)).
- [The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception](../../domains/secrets/decisions/0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md)
- [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](../../domains/secrets/decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md)
- [Application secrets never enter git, not even encrypted](../../domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md), which names these exceptions:
  - The SeaweedFS S3 write identity on kore-vps.
- [The drill-only identity is a recorded exception to only public recipients on the box](../../domains/data-protection/decisions/0294-the-drill-only-identity-is-a-recorded-exception-to-only-public-recipients-on-the-box.md)
- [The drill S3 read identity is a recorded exception to secrets living only in the store](../../domains/data-protection/decisions/0302-the-drill-s3-read-identity-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
- [The captured certificate Secret is a recorded exception to secrets living only in the store](../../domains/data-protection/decisions/0303-the-captured-certificate-secret-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
- [The ledger copy write credential is a recorded exception to secrets living only in the store](../../domains/data-protection/decisions/0314-the-ledger-copy-write-credential-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
- [The spike token file of kore-agent-runner is a recorded exception to secrets living only in the store, ending with the spike](../../domains/secrets/decisions/0324-the-spike-token-file-of-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-with-the-spike.md)
- [The client secret of one agent client on kore-agent-runner is a recorded exception to secrets living only in the store, ending before the second lane moves](../../domains/agent-runtime/decisions/0355-the-client-secret-of-one-agent-client-on-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-before-the-second-lane-moves.md)
- [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](../../domains/agent-runtime/decisions/0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)
- [The age key on kore-agent-runner is a recorded exception to secrets living only in the store, ending when the identity store moves into the secrets store](../../domains/secrets/decisions/0354-the-age-key-on-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-when-the-identity-store-moves-into-the-secrets-store.md)
- [The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](../../domains/agent-runtime/decisions/0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)
- [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](../../domains/agent-runtime/decisions/0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)
- [The GitHub App private key of agent-runtime is a recorded exception to secrets living only in the store](../../domains/agent-runtime/decisions/0362-the-github-app-private-key-of-agent-runtime-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
- [The agent-runtime operator client is one confidential client of local and nonprod, behind a flag that is off in local](../../domains/identity/decisions/0391-the-agent-runtime-operator-client-is-one-confidential-client-of-local-and-nonprod-behind-a-flag-that-is-off.md) names its client secret as a recorded exception to secrets living only in the store
- [The one-time production database copy is a recorded exception to secrets living only in the store, ending when the daily backup and its restore are proven](../../domains/secrets/decisions/0394-the-one-time-production-database-copy-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-when-the-daily-backup-and-its-restore-are-proven.md)
- [The backup write key is a recorded exception to secrets living only in the store](../../domains/data-protection/decisions/0397-the-backup-write-key-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
- [The secret of the lane client may sit on the agent runner host until 2027-01-31](../../domains/identity/decisions/0431-the-secret-of-the-lane-client-may-sit-on-the-agent-runner-host-until-2027-01-31.md) names its client secret as a recorded exception to secrets living only in the store
- [The T3 Code home on kore-agent-runner is a recorded exception to secrets living only in the store](../../domains/agent-runtime/decisions/0470-the-t3-code-home-on-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
- [The model gateway key of pi may sit on the agent runner host until 2027-01-31](../../domains/secrets/decisions/0465-the-model-gateway-key-of-pi-may-sit-on-the-agent-runner-host-until-2027-01-31.md) names its key as a recorded exception to secrets living only in the store
- [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](../../domains/secrets/decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md)
- [The downloaded key file of the app of kore-platform is a recorded exception](../../domains/secrets/decisions/0511-the-downloaded-key-file-of-the-app-of-kore-platform-is-a-recorded-exception.md)

_Enforced: `secret-path`, `sops-plaintext`._

Part of the [Platform principles](README.md).
