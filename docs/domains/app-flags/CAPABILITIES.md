---
status: active
summary: The capabilities App flags offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items.
last-verified: 2026-11-29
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
      decided-by: [77],
      environments: {},
    },
  ]
---

# App flags capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## app-flag-state

The platform holds each app's flag state in git and renders it into the app's
pods as the directory `/etc/kore/flags`, holding `flags.json`; anything unknown,
malformed or missing reads as off.

- **Decided by** ADR 0077's refinement of 2026-11-23 (accepted): an app flag's
  state is held in git and rendered into a file the app mounts. #2493 settles
  where the state file lives and whether ADR 0169 is accepted; once it does,
  `decided-by` is updated to name the ADRs it settles on.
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

## Not yet a capability

The flags manifest an app declares (`flags.yaml`) and its expiry warnings are
built, but rest on ADR 0169, which is `proposed`. They enter this list once
#2493 decides it.
