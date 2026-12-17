---
status: active
summary: The capabilities App flags offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the flag service holds the state ("Feature flagging is a service with an API and database tables"), and an app's flags manifest is decided by "An app declares its flags and the platform holds their state".
last-verified: 2026-12-16
capabilities:
  [
    {
      id: app-flag-state,
      title: "The flag service holds each app's flag state in database tables and answers through an API",
      status: decided,
      flag: app-delivery,
      products:
        [app-flags, ship-an-app, golden-path, app-release, evidence-activation],
      items: [1571, 2493, 2494, 2495],
      decided-by: [77, 169, 291],
      environments: {},
    },
    {
      id: app-flag-evaluation,
      title: "An app evaluates a flag for one user through OFREP and keeps the last good answer for 15 minutes",
      status: decided,
      flag: app-delivery,
      products: [app-flags, golden-path],
      items: [1572, 1573],
      decided-by: [77, 285, 291],
      environments: {},
    },
    {
      id: app-flag-declaration,
      title: "An app declares its flags in flags.yaml, default off and prefixed by its service, and an overdue flag only warns",
      status: decided,
      flag: none,
      flag-reason: "The manifest is read and attested, and an expiry warning only reports; a warning never fails a release, so no feature flag guards either",
      products: [app-flags, ship-an-app],
      items: [],
      decided-by: [169],
      environments: {},
    },
    {
      id: app-flag-staging,
      title: "An app flag turns on for one named user, one named group, a percentage of users and all users, and the service refuses an advance without proof",
      status: decided,
      flag: app-delivery,
      products: [app-flags, golden-path, evidence-activation, factory],
      items: [5698],
      decided-by: [77, 284, 285, 291],
      environments: {},
    },
  ]
---

# App flags capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## app-flag-state

The flag service holds each app's flag state in six database tables and answers through an API at `/api/v1`. Agents and people use the same calls. The service writes who, when, why and the proof for each change.

- **Decided by** these ADRs:
  - [Feature flagging is a service with an API and database tables](decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md) (proposed 2026-12-16). It replaces lines of the two ADRs below.
  - [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md)
  - [An app declares its flags and the platform holds their state](decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md#decision) (accepted on #2493, 2026-12-02)
- **Flag:** `app-delivery` for now. The platform flag `flag-service` replaces it when the plan adds it.
- **Products:**
  - App flags itself.
  - Ship an app from push to flag-on, which proves it end to end.
  - Golden-path app kit (#1572, #1573), App release pipeline (#1578) and Evidence and activation (#1524), which use the service.
- **Items:** #1571, #2494 and #2495 stay as history. [The plan](../../../infra/plans/25-flag-service.md) lists the build steps.
- **Environments:** none activated yet.

## app-flag-evaluation

An app asks the service for one flag and one user through OpenFeature and OFREP. The BFF wrapper keeps each last good answer in memory for 15 minutes. After that, and before the first answer, the flag reads off.

- **Decided by** [An app keeps the last good flag answer for 15 minutes and reads off before its first answer](decisions/0285-an-app-keeps-the-last-good-flag-answer-for-15-minutes-and-reads-off-before-its-first-answer.md).
- **Flag:** `app-delivery` for now.
- **Products:** App flags itself, and Golden-path app kit, whose BFF template holds the wrapper.
- **Items:** #1572 and #1573.
- **Environments:** none activated.

## app-flag-declaration

An app's `flags.yaml` lists each flag with its name prefixed by its service,
default off, owner, safety pattern, expiry and rollout. The platform workflow
attests the manifest, and an expiry warning reads the manifest and reports; a
flag past its expiry warns in the eval result and the owner digest, and never
fails a release.

- **Decided by**
  [An app declares its flags and the platform holds their state](decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md#decision)
  (accepted on #2493, 2026-12-02): "Declared by the app" and "Expiry warns and
  never blocks".
- **Flag:** none. The manifest is read and attested, and an expiry warning only
  reports; no feature flag guards either.
- **Products:** App flags itself, and Ship an app, whose eval reads the manifest.
- **Items:** none filed against it. The parser (`flags-manifest.ts`) and the
  expiry warnings (`flag-expiry.ts`) are built.
- **Environments:** none.

## app-flag-staging

A staged app flag has an ordered list of activation stages: one named user, one named group, a percentage of users and all users. The service holds the stage. It refuses an advance without the proof of the stage before and while a hold stands.

- **Decided by** these ADRs (all proposed 2026-12-16):
  - [Feature flagging is a service with an API and database tables](decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)
  - [A staged app flag reaches users in four stages and a canary that splits traffic stays refused](decisions/0284-a-staged-app-flag-reaches-users-in-four-stages-and-a-canary-that-splits-traffic-stays-refused.md)
  - [An app keeps the last good flag answer for 15 minutes and reads off before its first answer](decisions/0285-an-app-keeps-the-last-good-flag-answer-for-15-minutes-and-reads-off-before-its-first-answer.md)
- **Flag:** `app-delivery`, the flag that holds the app delivery machinery.
- **Products:**
  - App flags itself.
  - Golden-path app kit, whose BFF template holds the wrapper.
  - Evidence and activation, which posts each stage record.
  - Factory, whose `flag app hold-sync` command mirrors `hold all`.
- **Items:** [Decide how a feature activates for one user, a group, a percentage and all users, each stage on proof](https://github.com/corekraft/kore/issues/5698) (the decision).
- **Environments:** none activated.
