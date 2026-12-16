---
status: active
summary: The capabilities App flags offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the state file is decided by "An app declares its flags and the platform holds their state" (accepted on #2493) beside "Live proof gates activation, not merge", and an app's flags manifest is decided by "An app declares its flags and the platform holds their state".
last-verified: 2026-12-16
capabilities:
  [
    {
      id: app-flag-state,
      title: Per-app flag state mounted into the pod,
      status: decided,
      flag: app-delivery,
      products:
        [app-flags, ship-an-app, golden-path, app-release, evidence-activation],
      items: [1571, 2493, 2494, 2495],
      decided-by: [77, 169],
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
      title: "An app flag turns on for one named user, one named group, a percentage of users and all users, evaluated in the app from a mounted file",
      status: decided,
      flag: app-delivery,
      products: [app-flags, golden-path, evidence-activation, factory],
      items: [5698],
      decided-by: [77, 283, 284, 285, 286],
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

The platform holds each app's flag state in git and renders it into the app's
pods as the directory `/etc/kore/flags`, holding `flags.json`; anything unknown,
malformed or missing reads as off.

- **Decided by** [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md)'s refinement of 2026-11-23 (accepted): an app flag's
  state is held in git and rendered into a file the app mounts; and
  [An app declares its flags and the platform holds their state](decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md#decision)
  (accepted on #2493, 2026-12-02): the state is one file in this repository,
  separate from the app record.
- **Flag:** `app-delivery`, declared in `infra/catalog/flags.yaml` and off in
  every environment.
- **Products:** App flags itself; Ship an app from push to flag-on, which
  proves it end to end; and the domains that use the state: Golden-path app kit
  reads it (#1572, #1573), App release pipeline queues its changes (#1578) and
  Evidence and activation changes it (#1524).
- **Items:** #1571 (the state file and its validation), #2494 (the mount, a
  request to Golden-path app kit), #2495 (the hand-off, a request to App release
  pipeline) and #2493 (the decision).
- **Environments:** none activated yet.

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

A staged app flag has an ordered list of activation stages: one named user, one
named group, a percentage of users and all users. The platform renders the
state into a second key of the flag ConfigMap. The app evaluates it in its own
process. The app keeps the last good state when a document is bad. Every flag
reads off before the first good load.

- **Decided by** these ADRs (all proposed 2026-12-16):
  - [In-app evaluation of a mounted flag file is not a runtime flag service](decisions/0283-in-app-evaluation-of-a-mounted-flag-file-is-not-a-runtime-flag-service.md)
  - [A staged app flag reaches users in four stages and a canary that splits traffic stays refused](decisions/0284-a-staged-app-flag-reaches-users-in-four-stages-and-a-canary-that-splits-traffic-stays-refused.md)
  - [A flag document that is missing or invalid keeps the last good state, and a flag the document does not name reads off](decisions/0285-a-flag-document-that-is-missing-or-invalid-keeps-the-last-good-state-and-a-flag-the-document-does-not-name-reads-off.md)
  - [The flag ConfigMap carries a second key for staged flag state and the app outcomes stay in the git record](decisions/0286-the-flag-configmap-carries-a-second-key-for-staged-flag-state-and-the-app-outcomes-stay-in-the-git-record.md)
- **Flag:** `app-delivery`, the flag that holds the app delivery machinery.
- **Products:**
  - App flags itself.
  - Golden-path app kit, whose BFF template reads the document.
  - Evidence and activation, which writes each stage record.
  - Factory, whose judge reads the state files.
- **Items:** [Decide how a feature activates for one user, a group, a percentage and all users, each stage on proof](https://github.com/corekraft/kore/issues/5698) (the decision).
- **Environments:** none activated.
