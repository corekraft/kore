# Platform principles

How the platform converges, owns, pins and secures what it runs. Each line is the rule in short; its link holds the full rule.
Rules marked _Enforced_ or _Audited_ are checked by a hook; the rest are
guidance ([Enforcement](../README.md#enforcement)).

- **[It just works](it-just-works.md).** `kore local up` converges on the first run. A cluster-facing change merges behind a flag, and only `harness flag activate` turns a flag on, after recorded proof. A failed run fails fast and names the cause. _Audited: `flag-activation`; kb-check reports `harness flag audit`._
- **[Desired state lives in the repository, except tenant state](desired-state-in-repository.md).** Platform state is in git; tenant state goes to the Kore API's PostgreSQL. Kore coordinates upstream tools and never reimplements their reconciliation.
- **[One owner per resource](one-owner-per-resource.md).** Every resource has exactly one desired-state owner.
- **[Pin everything](pin-everything.md).** Tools, dependencies, charts, images, providers and policy bundles use exact versions; upgrades are deliberate and recorded.
- **[Applications stay provider-neutral](provider-neutral-applications.md).** Apps know nothing about k3d or any cloud; provider specifics belong to environments.
- **[Deploy what was verified](deploy-what-was-verified.md).** Images deploy by signed digest, never by tag. _Audited: `image-digest`._
- **[Secrets never touch disk or git in plaintext](no-plaintext-secrets.md).** Encrypt at rest, stream plaintext through stdin only; two recorded exceptions. _Enforced: `secret-path`, `sops-plaintext`._
- **[Audit before enforce](audit-before-enforce.md).** New policies start in audit mode; the loop may move a guardrail to enforce.
- **[Fail closed](fail-closed.md).** Admission stays closed until every prerequisite proves ready.

Back to [`AGENTS.md`](../../../AGENTS.md).
