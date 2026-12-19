---
status: active
summary: App flags runs the flagger, which holds each app's flag state, stages, holds and history in database tables and answers through an API and OFREP; an app declares its flags and reads them, and the service never decides a flag's stage by itself.
last-verified: 2026-12-19
owns:
  [
    "docs/domains/app-flags/**",
    "tools/kore/src/delivery/flags-manifest*",
    "tools/kore/src/delivery/flag-expiry*",
    "tools/kore/src/delivery/flag-state*",
    "tools/*/integration/contracts/app-flags/**",
    "infra/environments/*/flags/**",
    "apps/flagger/**",
  ]
---

# App flags

An application declares its own flags and reads them at run time. The flagger holds their state. App flags is the domain that runs this service. The service has an API for agents and people to create, read, change and stage a flag. Its database tables hold the state, the stages, the holds and the history. An app reads its answers through OpenFeature and OFREP and keeps the last good answer for 15 minutes.

The owner gave this feedback on the first design of this pull request: "it should be api driven.. maybe even db tables like an actual service". Owner-main read it as this target. The owner decides this text.

The design is in [Feature flagging is a service with an API and database tables](decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md).

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **The flagger** (capability `app-flag-state`). One service runs in each environment. It is its own app at `apps/flagger`. It ships through the golden path as a BFF with no frontend and has its own PostgreSQL claim. It opens no account and costs no money. Decided by [Feature flagging is a service with an API and database tables](decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md).
- **The API.** Agents and people use the same calls to declare, read, stage, return, hold and undo a flag. Each write takes an idempotency key and each refusal has a code. The roles are `app`, `platform-agent`, `lane-agent`, `hold-mirror` and `operator`.
- **Per-app flag state in tables.** Six tables hold the flags, the audiences, the stage records, the holds, the hold ceilings and the changes. The service writes a row for each change with who, when, why and the proof. The history only grows.
- **Evaluation through OFREP** (capability `app-flag-evaluation`). An app asks the service for one flag and one user. The golden-path BFF wrapper keeps the last good answer in memory for 15 minutes. After that, and before the first answer, the flag reads off. [An app keeps the last good flag answer for 15 minutes and reads off before its first answer](decisions/0285-an-app-keeps-the-last-good-flag-answer-for-15-minutes-and-reads-off-before-its-first-answer.md) holds the rule.
- **The flags manifest an app declares.** The platform has a parser for an app's `flags.yaml` and the expiry warnings (`flags-manifest.ts`, `flag-expiry.ts`). A flag has a name prefixed by its service, a default of off, an owner, a safety pattern, an expiry and a rollout. An expiry warning never fails a release. They rest on [An app declares its flags and the platform holds their state](decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) and are the capability `app-flag-declaration` in `CAPABILITIES.md`. The platform agent declares each flag to the service after a release verifies the manifest.
- **Staged flags** (capability `app-flag-staging`). A flag declared as `staged` turns on for one named user, one named group, a percentage of users and all users, in that order. The service refuses an advance without the proof of the stage before. A hold stops the advance. While `hold all` stands, an agent may turn a feature off and back on up to its start stage. Each stage's proof is in Evidence and activation.
- **The move from files.** The present flag files in `infra/environments/*/flags` and the overlay booleans keep working. Each flag moves by expand, then contract, and the cockpit-availability release does not wait for it.

## What it does not offer

- **A canary that splits traffic.** App flags does not offer it today; it would come as a filed capability request. A manifest may name the `canary` rollout kind, and the platform refuses it until then.
- **A decision about a flag.** The service refuses and records. The platform agent decides from evidence, and the owner decides money and the charter.
- **A flag for the platform's own features.** A `features:` entry in an overlay is a platform flag, and the service holds none. The service has no flag of its own.
- **A per-user evaluation log.** The service keeps no record of who read which flag. The read call lists no audience and no percentage. The service recomputes only the ceiling. A stage advances on its runtime proof, and stage 4 does not wait for [Capability request: a per-user platform source of measures for the treated and control comparison of staged app flags](https://github.com/corekraft/kore/issues/6155) ([A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison](../../decisions/0319-a-runtime-proof-from-an-agent-sandbox-proves-each-change-and-each-activation-stage-and-a-stage-advances-on-it-with-no-wait-and-no-comparison.md)).
- **A browser provider, a stream of changes or a bulk read.** The service answers OFREP for one flag and one user, inside the cluster.

## Next to other domains

- **Evidence and activation** decides when an app flag turns on, from an
  activation window, and posts the stage record to the service (#1524; [The platform turns an app flag on under a controlled rollout](../evidence-activation/decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md) and [The platform turns an app flag on from evidence it collected itself](../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)).
  It also governs the platform's own flags: the flag manifest
  `infra/catalog/flags.yaml`, proof and retirement ([A flag manifest declares each flag's kind, environments and prerequisites](../evidence-activation/decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md), [A feature flag retires after it soaks on in every environment it applies to](../evidence-activation/decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md)). App flags
  holds the state and never changes a stage by itself. The service refuses an advance without a confirmed stage record.
- **App release pipeline** releases the flagger like any app. The bump checklist refuses a release when a flag with `source: service` still has a key in the state file.
- **Golden-path app kit** owns the BFF template and its wrapper around the OFREP provider (#1572) and the static frontend that reads through its BFF (#1573). It owns the shape that renders the service.
- **Data services** owns the PostgreSQL claim of the service, **Database change safety** owns its migrations, and **Data protection** owns its backup.
- **Identity** declares the Keycloak clients of the service roles.
- **Factory** keeps the judge. The judge no longer reads state files of staged flags.
- **Ship an app from push to flag-on** proves the whole path end to end (#1580
  in local, #1534 on vps).
- **A flag in an environment overlay is not an app flag.** A `features:` entry
  is a platform flag, and App flags holds none ([Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md), refinement of
  2026-11-23).

## Invariants

- **The service holds the state.** The state of an app flag lives in the tables of the flagger. No file in git holds it for a staged flag. A flag with `source: file` keeps its file until its contract step
  ([Feature flagging is a service with an API and database tables](decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)).
- **One writer per kind of change.** The platform agent alone advances a flag. The lane agent, the operator and the platform agent return a flag. The app declares its flags and reads them, and never sets one
  ([Platform principles](../../principles/platform/README.md), One owner per resource).
- **The service refuses without proof.** An `advance` needs a confirmed stage record, a held stage time and no hold. The service writes who, when, why and the proof for each change. Nobody rewrites a change.
- **Undo is one call.** `undo` adds a row. It deletes nothing.
- **No raw user identifier sits in storage.** The service keeps a keyed hash of the subject. No table, log, trace or URL holds the raw identifier.
- **Fail closed, with one named exception.** A flag reads off when the service cannot answer. An app keeps the last good answer for 15 minutes first.
  ([Platform principles](../../principles/platform/README.md), Fail closed;
  [An app keeps the last good flag answer for 15 minutes and reads off before its first answer](decisions/0285-an-app-keeps-the-last-good-flag-answer-for-15-minutes-and-reads-off-before-its-first-answer.md)).
- **A flag turns on only from recorded proof.** An app flag's proof is a stage record whose source is `platform-window`, `live-run` or `owner-waiver`
  ([Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#refinement-2026-11-23-an-app-flag-is-proven-by-platform-evidence),
  refinement of 2026-11-23).
- **The delivery is dark until proven.** The service ships behind the platform flag `flag-service`. The flag turns on only through `harness flag activate`, after a recorded live-run outcome.
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **Provider-neutral.** An app reads through OpenFeature and OFREP, so a later swap of the evaluator needs no app change
  ([Platform principles](../../principles/platform/README.md), Applications use open standards).
- **Validated first.** The manifest is JSON-compatible YAML. Kore checks it against its schema before the platform agent declares a flag.

## Public contracts

The flagger has three read calls that other lanes may use. The OpenAPI file
`apps/flagger/openapi/read-api.openapi.json` lists them:

- `GET /api/v1/apps/{app}/flags/{flag}` (read),
- `GET /api/v1/apps/{app}/flags` (list),
- `GET /api/v1/apps/{app}/flags/{flag}/history` (history).

An app may use only these three calls and OFREP evaluate. The three contract files in
`apps/flagger/src/test/resources/contract` hold one recorded answer of each call.
`ReadApiOpenApiTest.kt` checks that each file fits its response schema and that each path
of the OpenAPI file is a route of `FlagsController.kt`.

The OpenAPI file and the three contract files change in one pull request. The lane of the
app updates its copy after that.

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `tools/kore/src/delivery/flags-manifest*` and `flag-expiry*`: the manifest
  parser and the expiry warnings. The rest of `tools/kore/src/delivery/` (the
  app eval that calls them, the attestations and the migration checks) is for
  the charters next door to claim; once one does, the ownership check reports
  the code domain as a straddle for the charters to settle.
- `tools/*/integration/contracts/app-flags/**`: the contract tests this domain
  writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- `apps/flagger/**`: the service. Its record `infra/services/flag-service.yaml` belongs to the suborgs charter, which owns `infra/services/**`.
- Not claimed: the app eval fixture `tools/kore/integration/delivery/fixtures/`,
  which App release pipeline's eval tests read; the workload and delivery
  charts, owned by the domains next door.

## Capability requests

App flags files these requests for the flagger:

- **Data services:** one CloudNativePG claim for the service, kept on `Retain`, with `backup: true`.
- **Database change safety:** the Flyway migrations of the six tables. Also the trigger that refuses an update, a delete and a truncate on `changes` and `stage_records`.
- **Data protection:** a restorable backup of the flag database and one restore proof before any real flag lives on kore-nonprod.
- **Golden-path app kit:** the BFF with no frontend, and the OFREP wrapper in the BFF template.
- **Identity:** the Keycloak clients `flags-platform-agent`, `flags-lane-agent`, `flags-hold-mirror` and `flags-cli`, and the group `platform-operators`.
- **Evidence and activation:** the stage record posted to the service, the return and the retry.
- **Factory:** the harness command `flag app hold-sync` and the shrunk judge precheck.

Earlier requests to App flags stay:

- the BFF reader (#1572)
- the frontend reader (#1573)
- the release queue (#1578)
- the stage decisions (#1524)
- the end-to-end proof

Two decisions answer the staged-flag requests:

- [Decide how a feature activates for one user, a group, a percentage and all users, each stage on proof](https://github.com/corekraft/kore/issues/5698)
- [Decide how Kore compares the users who have a change with the control group at each rollout stage](https://github.com/corekraft/kore/issues/5910)

The context map does not list these requests yet. A separate pull request adds them through the principles review.

## Open questions

- **The owner's yes.** The charter changes the invariant "No network flag service". The owner accepted the earlier text, so the owner decides this text again. Owner-main asks for it.
- **The reading of Part B.** Owner-main read the owner's words "yes agents can turn feature back on and off" as the rule in the hold ADR below. The owner can still correct it.
- **The fail-closed sentence.** [Fail closed](../../principles/platform/fail-closed.md) lets a decision record name an exception. [The 15 minute ADR](decisions/0285-an-app-keeps-the-last-good-flag-answer-for-15-minutes-and-reads-off-before-its-first-answer.md) names it. If the principles review refuses it, the sentence changes through that review.
- **Backup.** `database-backups` is off. No real flag lives on kore-nonprod until a restorable backup and a restore proof exist. The owner decides money only if the dump passes the free 10 GB or the 1 US dollar ceiling of [the off-host backup target decision](../data-protection/decisions/0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md).

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[An app declares its flags and the platform holds their state](decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)
(`accepted`) and
[An app reads its own flag outcomes from the git record](decisions/0213-an-app-reads-its-own-flag-outcomes-from-the-git-record.md)
(`accepted`). Both sit in `decisions/` here. Each has a refinement of 2026-12-16 that points to the first ADR below. Three more are `proposed`:

- [Feature flagging is a service with an API and database tables](decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)
- [A staged app flag reaches users in four stages and a canary that splits traffic stays refused](decisions/0284-a-staged-app-flag-reaches-users-in-four-stages-and-a-canary-that-splits-traffic-stays-refused.md)
- [An app keeps the last good flag answer for 15 minutes and reads off before its first answer](decisions/0285-an-app-keeps-the-last-good-flag-answer-for-15-minutes-and-reads-off-before-its-first-answer.md)

Three more sit in the domains next door: the [retry ADR](../evidence-activation/decisions/0287-a-refuted-staged-flag-restarts-only-by-a-recorded-retry-from-its-flag-owner-role-or-the-platform-agent.md), the [stage record ADR](../evidence-activation/decisions/0288-a-staged-flag-advances-only-on-a-stage-record-and-a-return-needs-a-return-record.md) and the [hold ADR](../factory/decisions/0289-a-hold-stops-a-staged-flag-s-advance-and-hold-all-lets-an-agent-turn-a-feature-off-and-back-on-up-to-its-start-stage.md).
