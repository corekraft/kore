---
status: active
summary: The capabilities App release pipeline offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the bump pipeline, its checklist merge, its revert, its per-app queue and its record digest are decided by "The platform bumps the app record and the judge merges it dark" (accepted 2026-12-02).
last-verified: 2026-12-02
capabilities:
  [
    {
      id: service-delivery-by-digest,
      title: Each golden-path service delivered from git by signed digest,
      status: proven,
      flag: platform-argocd-delivery,
      products: [app-release, ship-an-app, golden-path],
      items: [1110, 1300],
      decided-by: [43, 111],
      environments: { local: "idea 0047 outcome, live run 2026-11-19" },
    },
    {
      id: candidate-bump-pr,
      title: "The platform discovers, verifies and copies a signed candidate, then opens its bump pull request with no human",
      status: decided,
      flag: app-delivery,
      products: [app-release, ship-an-app],
      items: [1575],
      decided-by: [172],
      environments: {},
    },
    {
      id: bump-checklist-merge,
      title: "The judge merges a bump or revert by a deterministic checklist, with no agent pane and no ask of the owner",
      status: decided,
      flag: app-delivery,
      products: [app-release, ship-an-app],
      items: [1576],
      decided-by: [172],
      environments: {},
    },
    {
      id: bump-revert-rejected-list,
      title: "A deploy that is not Synced and Healthy within 15 minutes is reverted through git, and its digest goes on a rejected list",
      status: decided,
      flag: app-delivery,
      products: [app-release, ship-an-app],
      items: [1577],
      decided-by: [172],
      environments: {},
    },
    {
      id: delivery-queue-per-app,
      title: "Each application has one delivery queue for bumps, flag state changes and reverts, with a flag turned off and a revert going first",
      status: decided,
      flag: app-delivery,
      products: [app-release, ship-an-app, app-flags],
      items: [1578],
      decided-by: [172],
      environments: {},
    },
    {
      id: record-digest,
      title: "A service runs the digest its release file names, and the release lock's template digest only when it names none",
      status: decided,
      flag: app-delivery,
      products: [app-release, ship-an-app, golden-path],
      items: [1569, 2499],
      decided-by: [172],
      environments: {},
    },
    {
      id: app-flag-state-handed-to-workload,
      title: "The delivery ApplicationSet passes each service's app flag state to its workload",
      status: decided,
      flag: app-delivery,
      products: [app-release, app-flags, golden-path],
      items: [2495],
      decided-by: [169],
      environments: {},
    },
  ]
---

# App release pipeline capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## service-delivery-by-digest

The delivery ApplicationSet in `infra/charts/golden-path-delivery` generates one
Argo CD Application per registered service from git. Each Application deploys
the service's golden-path workload by signed digest, never by tag, and image
admission still decides what runs.

- **Decided by** [Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md)
  (accepted), which hands the configuration phase to Argo CD and composes the
  golden-path delivery values from the template lock. Also by
  [Run a Backstage and an Argo CD for the platform organization's operators](../portal/decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md)
  (accepted): "Argo CD syncs service workloads from git, by digest."
- **Flag:** `platform-argocd-delivery`, declared in `infra/catalog/flags.yaml`.
  It is on in local and off on vps and in managed-example.
- **Products:** App release pipeline itself; Ship an app from push to flag-on,
  which delivers a real app through it (#1580, #1581); Golden-path app kit,
  whose workload it delivers.
- **Items:** #1110 (the live run, then its activation) and #1300 (Argo CD as the
  one owner of the delivered namespace). Neither carries a shape label, so the
  status command counts no implementation item for it yet.
- **Environments:** local, from the confirmed live run recorded on
  [idea 0047](../../ideas/0047-platform-argocd-delivery-works-live-in-local.md)
  (2026-11-19). Local evidence never counts above `built` ([Local proof clears a flag for every non-local environment](../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)). vps waits
  on its own live run.

## candidate-bump-pr

The platform polls each registered application repository every 60 seconds for
signed digests, verifies the candidate itself, copies it by digest into the vps
registry with `crane copy` through the tailnet forward, verifies the copy with
cosign, and only then opens a bump pull request from its own `kore-platform`
identity. No application repository holds a token for this repository.

- **Decided by**
  [The platform bumps the app record and the judge merges it dark](decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md#decision)
  (accepted on #2498, 2026-12-02): "Pull, not push" and "Copy, then bump".
- **Flag:** `app-delivery`, a new platform flag off in every overlay, which
  turns on for vps only after a live run of one real application repository.
- **Products:** App release pipeline itself; Ship an app, which delivers through
  it.
- **Items:** #1575 (`shape:impl`, not built yet). The `kore-platform` App is the
  owner's to create later, so the vps run waits on it.
- **Environments:** none activated.

## bump-checklist-merge

The judge merges a bump or a revert with no agent pane and no ask of the owner,
only when every item of the deterministic checklist holds: the diff touches only
one record's digest and attestation references, the signer is on the trust list,
the attestations verify, the version is greater than the deployed one, the
digest is not rejected, the vps registry holds it, every flag in the manifest is
default off, and the attested safety pattern is dark-launched, feature-flagged,
expand-contract or no-behaviour-change. A failure leaves the pull request open
with the failed item.

- **Decided by**
  [The platform bumps the app record and the judge merges it dark](decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md#decision)
  (accepted on #2498, 2026-12-02): "The judge's checklist is deterministic". It
  revises [The judge approves a pull request through its own tool before it merges](../factory/decisions/0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md) for bump and revert pull requests only, and the merge still
  runs through [A deterministic merge tool merges on the principles review verdict](../factory/decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md)'s merge tool and the kore-judge identity.
- **Flag:** `app-delivery`.
- **Products:** App release pipeline itself; Ship an app.
- **Items:** #1576 (`shape:impl`, not built yet).
- **Environments:** none activated.

## bump-revert-rejected-list

When the Argo CD Application is not Synced and Healthy within 15 minutes of a
bump, the platform opens a `git revert` pull request, which the judge merges,
and writes the digest onto a rejected list in the record so it is never bumped
again. Old pods keep serving and migrations are never rolled back. A revert
returns the record to a digest that already ran and was verified, and needs only
that check and its signature.

- **Decided by**
  [The platform bumps the app record and the judge merges it dark](decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md#decision)
  (accepted on #2498, 2026-12-02): "A deploy that does not become healthy is
  reverted" and "A revert is judged by what it returns to".
- **Flag:** `app-delivery`.
- **Products:** App release pipeline itself; Ship an app.
- **Items:** #1577 (`shape:impl`, not built yet).
- **Environments:** none activated.

## delivery-queue-per-app

Each application has one queue shared by its bumps, its flag state changes and
its reverts: one bump is in flight at a time, and a newer candidate supersedes a
queued one but never one that merged. A flag turned on waits; a flag turned off
and a revert go first, since they are the owner's two emergency tools.

- **Decided by**
  [The platform bumps the app record and the judge merges it dark](decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md#decision)
  (accepted on #2498, 2026-12-02): "One queue per application", which applies
  the rule of [An app declares its flags and the platform holds their state](../app-flags/decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md#decision)
  that turning a flag off does not wait out a bump's window.
- **Flag:** `app-delivery`.
- **Products:** App release pipeline itself; Ship an app; App flags, whose state
  changes queue here.
- **Items:** #1578 (`shape:impl`, not built yet).
- **Environments:** none activated.

## record-digest

A service runs the digest its release file names. The release record gains an
optional per-service digest, attestation references and a rejected list, and the
delivery ApplicationSet uses the record digest when it is present and the release
lock's `templateImages` otherwise. #1569 built the expand step behind
`app-delivery`; #2499 is the contract step that drops the fallback after the
soak.

- **Decided by**
  [The platform bumps the app record and the judge merges it dark](decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md#decision)
  (accepted on #2498, 2026-12-02): "Expand-contract, behind a flag".
- **Flag:** `app-delivery`, off in every overlay.
- **Products:** App release pipeline itself; Ship an app; Golden-path app kit,
  whose workload runs the digest.
- **Items:** #1569 (closed, the expand step) and #2499 (`shape:impl`, the
  contract step, not built yet).
- **Environments:** none activated.

## app-flag-state-handed-to-workload

The delivery ApplicationSet passes each service's app flag state to its workload,
which the platform chart renders as one ConfigMap per application from the state
file in this repository. The workload mounts it as `/etc/kore/flags`, and a flag
change reaches the pods without a restart.

- **Decided by**
  [An app declares its flags and the platform holds their state](../app-flags/decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md#decision)
  (accepted on #2493, 2026-12-02): "Read at run time without a flag service".
- **Flag:** `app-delivery`, the flag of
  [app-flag-state](../app-flags/CAPABILITIES.md#app-flag-state).
- **Products:** App release pipeline itself; App flags, which owns the state;
  Golden-path app kit, which mounts it.
- **Items:** #2495 (`shape:impl`, a request from App flags, not built yet).
- **Environments:** none activated.
