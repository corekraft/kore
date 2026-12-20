---
status: active
summary: The Kore API keeps tenant state as data in PostgreSQL, offers it through a resource layer and a task layer, and lets an app repository register its own services, databases, names, grants and secret references without a change to the Kore repository. The Kore API spec sets the direction; no ADR accepts a decision yet, so each capability waits at state decided.
last-verified: 2026-12-12
owns:
  [
    "docs/domains/kore-api/**",
    "infra/kore-api/**",
    "tools/*/integration/contracts/kore-api/**",
    "tools/kore/src/kore-api/**",
    "tools/kore/src/cli/commands-kore-api*",
    ".github/workflows/kore-api-*",
  ]
---

# Kore API

Adding a service today means a record file merged into the Kore repository,
through a ticket, a writer, a judge and a full test run. A service record is
code, yet it is tenant data, so an app team cannot register its own services.
The Kore API is the domain that takes that change through an API instead. It
keeps tenant state as data and offers it the same way to a person, an agent and
a pipeline. It is the only writer of the tenant objects that reach a cluster.

The direction is set by [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190).
No ADR accepts these decisions yet. Each capability is at state decided, which is not shipped.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

Each item below is an offer of the spec. Each is an entry of [CAPABILITIES.md](CAPABILITIES.md) at state decided until an accepted ADR decides it ([A product is long-lived and has one lane, and each ticket names one capability](../../decisions/0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md)).

- **Tenant state as data.** The Kore API is the only source of truth for the
  tenant objects: services, databases, names, grants and secret references. It
  keeps them in PostgreSQL. The Kore repository keeps the platform's own state
  and the record of each suborg the platform starts. This changes the
  AGENTS.md rule that desired state lives in the repository, and that change
  waits for its own ADR.
- **One signed release per app version.** For each accepted app version, CI
  makes one release: the image digest and one Helm chart, both signed one time
  and used by every environment. Each environment adds only its hostname,
  replica count, flag state and secret references, which the Kore API keeps as
  tenant state. Argo CD syncs the chart by its digest. A rollback sets the
  previous digest, and the Kore API keeps a history of each digest.
- **A namespace per service.** Each service gets its own namespace, named
  `<service>-<suborg>-<environment>`, with the tenant, organization, product
  and team labels. The service, database claim, hostname claim, grant and secret
  reference objects live in that namespace. Organization stays cluster-scoped.
  The Kore API refuses a name another service holds and a name over 63
  characters. A new ADR replaces
  [A suborg is the namespace, quota and trust boundary of its services](../suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md)
  for services.
- **One writer of tenant objects.** Admission refuses a tenant object from every
  identity except the Argo CD sync identity. A person can read the objects with
  kubectl and cannot write them.
- **One validation source.** The CRD schema and its CEL rules check each object,
  and the Kore API checks the same schema on each request. The Kore API also
  checks what crosses objects: grants, unique names and the quota sum of a
  suborg. `kore validate` reads the same schema for the records in git.
- **Two layers of API.** The resource layer applies, gets and deletes objects in
  the CRD shape, idempotently. Systems and the delivery loop use it, and it is
  the escape hatch. The task layer offers verbs such as `app create`,
  `service deploy`, `db add`, `name claim`, `grant`, `secret ref`, `promote`,
  `status` and `teardown`, and each ends in a resource apply. One operation
  catalog generates the CLI commands, the MCP tools and the REST endpoints.
- **Self-service registration.** An app repository registers its own services,
  databases, names, grants and secret references through the task layer. Each
  task is idempotent by name, accepts `--dry-run`, gives JSON output, and gives
  each error its field path, cause and fix. A long task returns an operation id
  that `wait` follows, and each result names the next step.
- **Three kinds of caller.** A person signs in through Keycloak, and the
  products and teams of the person set the access. A system such as the
  delivery loop uses an API token for one suborg, held in OpenBao. A pipeline
  uses a GitHub OIDC token, checked against the repositories and refs that the
  suborg accepts.
- **Promotion from nonprod to prod.** One Kore API serves both environments. A
  change lands in kore-nonprod first. The prod digest moves when the nonprod
  Application is Healthy and its canary is green for a set time. A failure stops
  the promotion and reverts nonprod.
- **Its own app on the golden path.** The Kore API is a golden-path app on the
  Kotlin BFF template, with a CloudNativePG database, in the `platform` suborg on
  kore-prod. Its own record stays in the Kore repository, so the platform can
  start it before the Kore API runs, and it registers itself after that start.
- **Git records behind a flag.** While the flag is off, the records in git work
  as before. An import command loads one suborg into the Kore API, and its
  services then move to their own namespaces and to the OCI charts, one suborg
  at a time.

## What it does not offer

- **A change to another domain's code.** It files a capability request into
  that domain's backlog instead
  ([Lanes are products built from capabilities](../../decisions/0190-lanes-are-products-built-from-capabilities.md)).
- **The suborg layout.** Suborg records, the suborg quota and the Organization
  composition stay with [Suborg tenancy](../suborgs/CHARTER.md) until a suborg
  moves to the Kore API.
- **Secret values.** It holds secret references. The values stay with
  [Secrets](../secrets/CHARTER.md).
- **Admission rules.** It asks for the admission rule that refuses other
  writers. The engine and its constraints stay with
  [Admission policy](../policy/CHARTER.md).
- **The name of the new product and its lane.** The spec leaves both open, and
  this charter does not decide them.

## Next to other domains

The Kore API asks each domain below for a capability and never changes its
code. The domains below own what the Kore API uses, and each one's charter
says what it owns.

- **Suborg tenancy** owns the Organization and Service APIs, the namespace per
  suborg and the quota the Kore API sums. The per-service namespace this
  domain proposes replaces the suborg namespace for services, so the two
  charters must agree before a suborg moves.
- **Name serving** owns hostname ownership and the gateways that serve a name.
  A hostname claim is a request against it.
- **Secrets** owns the store that a secret reference points at, and the token
  source behind a system's API token.
- **Identity and access** owns the Keycloak sign-in of a person and the
  workload identity a grant names.
- **Images** owns the registry the chart is pushed to, and the cosign signing
  that the chart follows.
- **Admission policy** owns the Gatekeeper engine that refuses a second writer
  of tenant objects.
- **App release pipeline** owns the golden-path delivery chart and the Argo CD
  Application that syncs a digest, and so the promotion's rollback path.
- **Golden-path app kit** owns the BFF template the Kore API is built from.
- **Data services** owns the PostgreSQL database claim the Kore API and each
  service use.
- **Data protection and recovery** owns the backup and restore of the Kore API's
  database, which a rebuild restores before a tenant syncs.

## Invariants

- Only the Argo CD sync identity writes a tenant object.
- A per-service namespace name is unique across services and at most 63
  characters.
- The service quotas of a suborg together never exceed its suborg quota. The
  Kore API refuses a change that breaks this.
- A task is idempotent by name, and a resource call is idempotent.
- A failure stops changes, not apps: when the Kore API is down, Argo CD keeps
  the last digest and the apps keep running.
- The prod digest moves only after the nonprod Application is Healthy and its
  canary is green for the set time.

## Owned code

No code exists yet. The globs in the front matter claim the paths the domain
will own: the app's chart and record under `infra/kore-api/`, the library under
`tools/kore/src/kore-api/`, its CLI commands under
`tools/kore/src/cli/commands-kore-api*`, its workflows under
`.github/workflows/kore-api-*`, and the contract tests it writes as a requester
under `tools/*/integration/contracts/kore-api/`
([context map](../context-map.md#cross-domain-products)).

## Capability requests

The Kore API asks these domains for capabilities. No request is filed yet. Each
one is filed when the ticket that needs it is written:

- **Suborg tenancy:** the namespace per service and the quota sum.
- **Name serving:** the hostname claim.
- **Secrets:** the secret reference and the system token source.
- **Identity and access:** the Keycloak sign-in and the workload identity.
- **Images:** the signed chart and the registry it is pushed to.
- **Admission policy:** the refusal of a second writer.
- **App release pipeline:** the digest sync and the promotion.
- **Golden-path app kit:** the BFF template.
- **Data services:** the database claim.
- **Data protection and recovery:** the backup and restore of the Kore API's
  database.

## Open questions

- **The off-host backup of the Kore API's database.** It needs a backup target
  outside the host, and the R2 spend that pays for it is an owner item
  ([The owner keeps only money](../../decisions/0222-the-owner-keeps-only-money.md)). The
  Kore API's database cannot have that backup until the owner decides it.
- **The first new product that uses the Kore API.** The spec leaves it open.
- **The name of the new product and its lane.** The spec leaves both open, and
  this charter does not decide them.

## Decisions

No ADR of this domain is accepted yet. The spec asks for one ADR for each of its
decisions, and each decision is a capability at state decided until its ADR is accepted.
Each ADR lands in this folder, or in
[`docs/decisions/`](../../decisions/) when it binds three or more domains.
