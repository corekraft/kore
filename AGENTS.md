# AGENTS.md

Rules for working in this repository. Before a change, read the section index each change touches, then the full text of each rule it touches. Rules marked _Enforced_ or _Audited_ are checked by hooks; the rest are guidance ([Enforcement](docs/principles/README.md#enforcement)). Find plans and ADRs through [`docs/index.md`](docs/index.md).

## Principles

- [Platform](docs/principles/platform/README.md): it just works, a change activates in stages on proof, each app requests its desired state from its own repository, one owner per resource, each domain decides with its own experts, pin everything, apps use open standards, deploy often from one trusted release, secrets live only in the secrets store, fail closed, repeated friction improves the tooling, everything has a canonical name that a person and an agent both use.
- [Platform agents](docs/principles/platform-agents/README.md): an agent is a first-class user with structured output, actionable errors and documents written for it in ASD-STE100, agents work with agents through recorded requests, agent expectations only expand.
- [Safety](docs/principles/safety/README.md): agents have full autonomy except for money, data outlives its workload, restore drills prove each backup, every operation is safe to retry.
- [Testing](docs/principles/testing/README.md): try each change as its user, keep the ticket open until it holds the proof, observe each rollout stage against the control group, tests come first and drive the interface.
- [Changes](docs/principles/changes/README.md): merging is safe when the change follows its safety pattern and the required checks are green, record each significant change as an ADR.

## Secrets

- No application secret enters git, not even encrypted. Application secrets enter the platform only through the secrets API of the Secrets product ([Application secrets never enter git, not even encrypted](docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md)). The one exception is the direct write of the sign-in test job, a recorded exception to [Secrets live only in the secrets store](docs/principles/platform/secrets-live-in-the-store.md).
- A secret value lives only in the secrets store ([Secrets live only in the secrets store](docs/principles/platform/secrets-live-in-the-store.md)). Twenty-three recorded exceptions apply. Their records name them:
  - [The OpenBao static seal key is a recorded exception to no plaintext on disk](docs/domains/secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)
  - [The secrets store root key has a Cloudflare KV copy and a keychain copy, and a read-only KV token replaces the OpenBao static seal key as the recorded exception](docs/domains/secrets/decisions/0299-the-secrets-store-root-key-has-a-cloudflare-kv-copy-and-a-keychain-copy-and-a-read-only-kv-token-replaces-the-openbao-static-seal-key-as-the-recorded-exception.md)
  - [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](docs/domains/secrets/decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md)
  - [Application secrets never enter git, not even encrypted](docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md), which names the SeaweedFS identity
  - [The drill-only identity is a recorded exception to only public recipients on the box](docs/domains/data-protection/decisions/0294-the-drill-only-identity-is-a-recorded-exception-to-only-public-recipients-on-the-box.md)
  - [The drill S3 read identity is a recorded exception to secrets living only in the store](docs/domains/data-protection/decisions/0302-the-drill-s3-read-identity-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
  - [The captured certificate Secret is a recorded exception to secrets living only in the store](docs/domains/data-protection/decisions/0303-the-captured-certificate-secret-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
  - [The ledger copy write credential is a recorded exception to secrets living only in the store](docs/domains/data-protection/decisions/0314-the-ledger-copy-write-credential-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
  - [The spike token file of kore-agent-runner is a recorded exception to secrets living only in the store, ending with the spike](docs/domains/secrets/decisions/0324-the-spike-token-file-of-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-with-the-spike.md)
  - [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](docs/domains/agent-runtime/decisions/0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)
  - [The age key on kore-agent-runner is a recorded exception to secrets living only in the store, ending when the identity store moves into the secrets store](docs/domains/secrets/decisions/0354-the-age-key-on-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-when-the-identity-store-moves-into-the-secrets-store.md)
  - [The client secret of one agent client on kore-agent-runner is a recorded exception to secrets living only in the store, ending before the second lane moves](docs/domains/agent-runtime/decisions/0355-the-client-secret-of-one-agent-client-on-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-before-the-second-lane-moves.md)
  - [The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](docs/domains/agent-runtime/decisions/0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)
  - [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](docs/domains/agent-runtime/decisions/0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)
  - [The GitHub App private key of agent-runtime is a recorded exception to secrets living only in the store](docs/domains/agent-runtime/decisions/0362-the-github-app-private-key-of-agent-runtime-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
  - [The agent-runtime operator client is one confidential client of local and nonprod, behind a flag that is off in local](docs/domains/identity/decisions/0391-the-agent-runtime-operator-client-is-one-confidential-client-of-local-and-nonprod-behind-a-flag-that-is-off.md) names its client secret as a recorded exception to secrets living only in the store
  - [The one-time production database copy is a recorded exception to secrets living only in the store, ending when the daily backup and its restore are proven](docs/domains/secrets/decisions/0394-the-one-time-production-database-copy-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-when-the-daily-backup-and-its-restore-are-proven.md)
  - [The backup write key is a recorded exception to secrets living only in the store](docs/domains/data-protection/decisions/0397-the-backup-write-key-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
  - [The secret of the lane client may sit on the agent runner host until 2027-01-31](docs/domains/identity/decisions/0431-the-secret-of-the-lane-client-may-sit-on-the-agent-runner-host-until-2027-01-31.md) names its client secret as a recorded exception to secrets living only in the store
  - [The T3 Code home on kore-agent-runner is a recorded exception to secrets living only in the store](docs/domains/agent-runtime/decisions/0470-the-t3-code-home-on-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store.md)
  - [The model gateway key of pi may sit on the agent runner host until 2027-01-31](docs/domains/secrets/decisions/0465-the-model-gateway-key-of-pi-may-sit-on-the-agent-runner-host-until-2027-01-31.md) names its key as a recorded exception to secrets living only in the store
  - [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](docs/domains/secrets/decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md)
  - [The downloaded key file of the app of kore-platform is a recorded exception](docs/domains/secrets/decisions/0511-the-downloaded-key-file-of-the-app-of-kore-platform-is-a-recorded-exception.md)

  Any other plaintext secret on disk, and any other identity on the box, is a violation.

## Tools

- A tool under `tools/` is written in TypeScript: add no new shell, `.mjs` or Python file there ([A tool in this repository is written in TypeScript](docs/decisions/0424-a-tool-in-this-repository-is-written-in-typescript.md)).

## Agent skills

- Issues live in GitHub Issues on `corekraft/kore`, through `gh` ([issue tracker](docs/agents/issue-tracker.md)).
- Triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix` ([triage labels](docs/agents/triage-labels.md)).
- Domain docs: read `docs/domains/context-map.md`, then the domain's `CHARTER.md`, `GLOSSARY.md` and `decisions/`; the root `GLOSSARY.md` is the term index ([domain docs](docs/agents/domain.md)).
