---
status: active
summary: The capabilities App release pipeline offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the bump pipeline waits on ADR 0172's decision.
last-verified: 2026-11-29
capabilities:
  [
    {
      id: service-delivery-by-digest,
      title: Each golden-path service delivered from git by signed digest,
      status: decided,
      flag: platform-argocd-delivery,
      products: [app-release, ship-an-app, golden-path],
      items: [1110, 1300],
      decided-by: [43, 111],
      environments: { local: "idea 0047 outcome, live run 2026-11-19" },
    },
  ]
---

# App release pipeline capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## service-delivery-by-digest

The delivery ApplicationSet in `infra/charts/golden-path-delivery` generates one
Argo CD Application per registered service from git. Each Application deploys
the service's golden-path workload by signed digest, never by tag, and image
admission still decides what runs.

- **Decided by** [ADR 0043](../portal/decisions/0043-platform-configuration-through-argo-cd.md)
  (accepted), which hands the configuration phase to Argo CD and composes the
  golden-path delivery values from the template lock. Also by
  [ADR 0111](../portal/decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md)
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
  (2026-11-19). Local evidence never counts above `built` (ADR 0188). vps waits
  on its own live run.

## Not yet a capability

These are built or planned, but rest on
[ADR 0172](decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md),
which is `proposed`. A capability enters this list only once an accepted ADR or
a closed decision item decides it. #2498 asks for that decision.

- **The record digest:** a service runs the digest its release file names, and
  the release lock's template digest only when it names none. Built by #1569
  behind `app-delivery` as the expand step; #2499 is its contract step.
- **Candidate to bump pull request with no human** (#1575).
- **The bump checklist merge** (#1576).
- **The automatic revert and the rejected list** (#1577).
- **One delivery queue per app, with reverts and flags turned off first**
  (#1578).
- **Each service's app flag state handed to its workload** (#2495, a request
  from App flags). It waits on #2493, which says where that state lives.
