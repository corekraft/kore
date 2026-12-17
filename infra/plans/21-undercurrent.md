---
status: done
summary: Superseded 2026-12-09 by the Undercurrent on corekraft.ca Plan (infra/plans/23-undercurrent-on-corekraft.md). Accepted 2026-12-06. Undercurrent, a live shared board in corekraft/undercurrent, is refined by a grilling pair, rewritten in STE100 and sliced for Haiku and Sonnet writers on kore-agents, then built side by side with the platform and run on kore-vps as its canary tenant; an in-cluster prober logs one record a minute into one log per day, and the plan is done when 14 daily logs show no down minute across 10 platform activations and 10 app releases.
last-verified: 2026-12-08
---

# Undercurrent Plan

> **Superseded (2026-12-09)** by the
> [Undercurrent on corekraft.ca Plan](23-undercurrent-on-corekraft.md). The
> owner stopped this plan's lead. That plan reuses parts of this one by link.

## Purpose

The platform has 50 capabilities built behind flags that are off, 0 flags on in
vps, and no app a person can open. The factory measures itself by product
outcomes closed per week ([The delivery loop improves itself inside an owner charter](../../docs/decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md)), and the outcomes it closes are not yet
visible to anyone.

This plan gives the platform one tenant that is always on and always changing:
**Undercurrent**, a live shared board. The factory builds it from this plan
with minimal supervision, in the same weeks it builds the platform under it.
The app proves the platform's durability by measurement: the platform changes,
the app changes, and a prober counts every minute that was down.

The plan has three goals:

1. **A working app, end to end.** A team's repository becomes a signed digest
   and a Service in its suborg. The platform then gives it an HTTPS address,
   sign-in, a default dashboard and a Backstage entity. No person edits a file
   by hand.
2. **A canary.** Every platform change that reaches kore-vps runs under live
   traffic, and the prober decides whether it kept its promise.
3. **Demand-driven platform work.** When the app needs something, it files a
   capability request. The platform builds what a real tenant asked for, in
   that order.

## The App

Undercurrent is a real-time shared board: signed-in people place tiles, see
each other's cursors and an activity feed. The factory builds it on the golden
path and nothing else:

- A static frontend and a Kotlin BFF from the golden-path template.
- The frontend is React with strict TypeScript, built to static files. TanStack
  Query holds its server state. ESLint checks it with the SonarJS and De Morgan
  rules, and a warning fails the check (owner, 2026-12-07).
- Vitest runs the frontend tests. The BFF tests use Kotest with MockK (owner,
  2026-12-07).
- One PostgreSQL claim. Fan-out across replicas uses `LISTEN/NOTIFY` or a
  sequence table, never in-memory state.
- Server-sent events with `Last-Event-ID`. Every event carries a sequence
  number, so a gap is detectable by the client and by the prober.
- A platform ribbon in the page shows the digest and pod that serve the request.
  It also shows the number of deploys seen since the page opened and the
  lost-event counter.
- Migrations are expand-contract only.
- `preStop` drain and a termination grace period long enough for a client to
  reconnect to another pod.

The app lives in its own repository,
[`corekraft/undercurrent`](https://github.com/corekraft/undercurrent), created
on 2026-12-06, and runs on kore-vps. It reaches the platform only through
public contracts: the golden-path template, the `Service` record, its
`flags.yaml`, and the delivery pull. It never imports platform code, so the
repository boundary enforces the boundary the plan is testing.

## What "Down" Means

"Nothing goes down" is a measured claim. The prober decides it.

- **The prober** is a recurring call inside the cluster, once a minute. Each
  call opens an SSE connection with the last sequence number it saw. It writes a
  tile, reads it back, and writes one record. The record holds the minute, the
  HTTP results, the sequence numbers received, any gap, and the digest and pod
  that served it. The platform delivers it like any other workload, in its own
  namespace.
- **One log per day.** Records go to one log per UTC day, named `<yyyy-mm-dd>`,
  so a full day holds 1440 records. A day's log closes at midnight UTC and is
  never rewritten. The canary report reads one day or a range of days and
  prints the counters as JSON.
- **Down** is a minute with a failed request, a sequence gap, or no record at
  all. A reconnect with no gap is not down.
- **Measured on kore-vps only.** Live proofs create and destroy local clusters,
  so local never counts.
- **The prober shares the cluster.** When the cluster or the host is down, the
  prober is down too, and that minute has no record. A missing record counts
  as down, so an outage cannot hide.
- **Declared exclusions,** each listed in the canary report when it happens:
  - A host maintenance window on kore-vps. It is one k3s node, so a k3s or
    kernel upgrade stops every pod. The owner decided on 2026-12-06 that
    kore-vps is the host, so this exclusion stays.
  - A change already documented as causing an outage, such as
    `gateway-class-change-release`. Before such a change runs on kore-vps, the
    owning lane files a zero-downtime variant. Or the lane records the outage as
    a planned exclusion with its expected length.

## Owner Items

None are open. The owner settled the money and account questions on
2026-12-06:

1. The repository `corekraft/undercurrent` exists, public like kore.
2. kore-vps is the host. No second node.
3. No outside uptime service. The prober runs inside the cluster.

The factory decides these items, through the advisor and with its gates. They
are the Backstage GitHub App and its credential, activation of each flag on
kore-vps, the engineers' read policy, and every API change below.

## Refinement Route

Each step below goes through the Refinement Route before any writer starts on
it. All of it runs on kore-agents.

1. **Grilling pair.** A griller and an answerer take the step through
   `/grill-with-docs` and `/to-spec`. The answerer settles domain questions
   from the glossary, the code and version-matched sources. The advisor settles
   a product choice the evidence cannot.
2. **STE100.** The spec and each ticket are rewritten with the `asd-ste100`
   skill. This way a small model cannot misread an instruction, an acceptance
   criterion or a command.
3. **Slicing.** `/to-tickets` cuts the spec. Ticket review returns any ticket
   that one Haiku or Sonnet writer cannot finish in one pull request. Each
   returned ticket gets a smaller slice. Slicing repeats until every ticket
   passes.
4. **Side by side.** Undercurrent's tickets and the platform tickets they need
   go into one frontier, joined by blocking edges. A capability request blocks
   the app ticket that needs it. The app ticket never blocks the capability
   request, so the platform and the app advance in the same weeks.

The default writer is Haiku at high effort. A ticket sent back twice moves to
Sonnet.

## Who Does What

| Role                       | Does                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------- |
| Owner                      | `hold all`. Nothing else is open.                                                                 |
| Main session               | Starts the Refinement Route on kore-agents for each step, in step order.                          |
| Griller and answerer       | The grilling pair of the Refinement Route.                                                        |
| Ticket review              | Returns any ticket too large for one Haiku or Sonnet writer.                                      |
| Advisor                    | Decides each decision item and each routed question.                                              |
| Researcher and challenger  | Write and test a brief where the advisor asks for one.                                            |
| `product-ship-an-app` lead | Picks Undercurrent's ready tickets in tier order, starts writers and judges, lands pull requests. |
| Platform product leads     | Treat an Undercurrent capability request like any ranked ticket of their product.                 |
| Writers                    | Haiku or Sonnet. Change files in one repository per ticket: kore or undercurrent.                 |
| Judge                      | Merges by checklist. App bumps and reverts use the existing deterministic checklist.              |
| Mac main session           | Runs live proofs, on kore-vps only, and records their outcomes.                                   |
| Goal-check                 | Reads the canary report for each idea that names kore-vps.                                        |

No new role and no new lane. Undercurrent's tickets carry the existing
`product-ship-an-app` label (value 13, urgent), so they rank first and count
toward the primary metric without a change to `docs/domains/ranking.yaml`.

## The Rules

1. **Walking skeleton first.** Nothing past step 2 starts before the canary is
   live on kore-vps and the prober writes its daily log. A feature with no
   canary under it is inventory.

   **Exception (2026-12-08).** The three board tickets of
   [the advisor ruling on the board path](https://github.com/corekraft/kore/issues/3481#issuecomment-7522192462)
   may start now. They work in `local` only, behind `golden-path-app-images`.
   They add no app feature. No other work gets this exception.

2. **The app pulls the platform.** When an Undercurrent ticket needs a
   capability the platform does not offer, its writer stops. The writer files a
   `Capability request:` issue against the owning product, linked as a blocking
   edge. It never works around the gap in app code.
3. **Each step follows [Work is shaped as decision, contract, flagged implementation, live proof and activation](../../docs/decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md):** decision, contract, implementation
   behind a flag, live proof, activation.
4. **Switches open git changes.** No Backstage action, no app and no prober
   writes to the cluster. A switch opens a pull request to a record; the judge
   merges it; Argo and the compositions reconcile it.
5. **Turning off is fast. Turning on must pass its gate.** A capability or flag
   turned off goes first in its queue and needs no live proof. Turning one on
   needs its recorded outcome. Removing a capability that holds data needs a second
   opt-in and a backup that restored.
6. **Canary gates start in audit.** The first canary gate only reports a down
   minute on the activation it overlapped. The gate moves to enforce only after
   its audit window shows no false positive (AGENTS.md, A change activates in stages, each on proof).
   It then holds kore-vps activations after a down minute.
7. **Factory work stays inside its budget.** The canary report, the canary
   gate and any harness change in this plan are `product-factory`. They count
   against the 30 percent limit. Product tickets on this plan's critical path
   start first.
8. **One repository per pull request.** A change that touches both kore and
   undercurrent takes two pull requests. Kore's pull request comes first. The
   platform's pull request blocks the app's pull request.

## Live Runs

- Every session of this plan runs on kore-agents.
- Live proofs run only on kore-vps, from the main session on the Mac, as the
  [Capability Tiers Plan](19-capability-tiers.md) says. They wait until
  [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404)
  lets kore-vps accept deploys.
- After #1404, the canary runs on kore-vps, and every kore-vps activation is a
  live run under the canary. The main session on the Mac records the canary report for the
  activation's window in the outcome.
- A proof that destroys or recreates the cluster never names kore-vps, and it does not run on kore-agents.
- The main session on the Mac keeps one live run at a time, as today.

## Steps

### Step 1: Unblock the skeleton

- Route #3123 to the advisor. It is `paused`, and paused items never spawn, so
  the suborg chain waits until the advisor decides it.
- Rank #1404 (deliver kore onto vps) and #1580's open blockers (#1565, #1568,
  #1571, #1572, #1578, #1586, #1587) as this plan's critical path.
- Decision: whether the skeleton waits for the whole of #1580 (shadow and
  break-glass migrations). Or the skeleton ships first on the delivery already
  on in local (`platform-argocd-delivery`). That delivery sends a Service by
  signed digest from the release lock. The skeleton then moves to `app-delivery`
  when #1580 lands.
- Done when: the advisor has decided both, and the critical path carries
  `tier:0`.

### Step 2: The canary is live

- The golden-path skeleton of the board, with SSE and its sequence numbers. It
  includes the platform ribbon, one PostgreSQL claim, and the `Service` record
  `undercurrent` in a suborg of `platform`.
- The per-minute prober, its daily logs, and the canary report.
- Live proof on kore-vps once
  [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404) lands.
- Done when: Undercurrent answers on its HTTPS address on kore-vps and one full
  daily log shows no down minute.

### Step 3: Delivery from its own repository

- Undercurrent moves to `app-delivery`: poll, verify, copy, bump pull request,
  judge, Argo, automatic revert. This is #1581 with Undercurrent as its real
  app repository.
- An app flag (`undercurrent-reactions`) turned on by the platform under a
  controlled rollout.
- A deliberately failing release that never takes traffic and that the platform
  reverts.
- Done when: the outcome on #1581 names Undercurrent, and the canary report for
  the window shows no down minute.

### Step 4: The canary gate, audit

- Each recorded kore-vps activation outcome carries the canary report for its
  window. A down minute marks the activation in the report.
- Done when: the audit has run across at least five kore-vps activations.

### Step 5: Backstage shows it

- Decision: ship a Backstage frontend (catalog, Kubernetes and Argo CD views)
  in `images/backstage`, behind a new flag.
- Contract: optional `owner`, `description` and `repository` fields on
  `Service`, expand-contract.
- The catalog provider writes owner, description, links (HTTPS address,
  dashboard, repository, Argo CD), lifecycle from the environments, and one
  `Resource` entity per data claim.
- Decision: a read-only `platform-engineers` policy scoped to the reader's
  organization, refining [Backstage reads the Argo CD view as its own service account, gated by the operators policy](../../docs/domains/portal/decisions/0180-backstage-reads-the-argo-cd-view-as-its-own-service-account-gated-by-the-operators-policy.md), with a negative test.
- Done when: a signed-in engineer sees Undercurrent with its pods and its Argo
  history, and an engineer of another organization sees nothing.

### Step 6: Service switches

- Contract: `spec.capabilities` on `Service`, versioned. The first capability
  is `database`. Each later one exists only when its composition does.
- Decision: the Backstage GitHub App and the judge checklist for record pull
  requests. The App may only open pull requests that change records.
  Turning off and data removal take separate, stricter routes.
- The switch menu comes from the flag manifest: on here, built but off here
  (greyed, with its proof), or hidden. `requires` edges become switch
  dependencies.
- App flags from Undercurrent's `flags.yaml` on the same page, through the
  per-app queue (#1578).
- Done when: Undercurrent's team turns on a capability from Backstage, the
  switch reaches ready from the claim's status, and the canary shows no down
  minute.

### Step 7: Platform control

- A Platform page for `platform-operators`: every capability by environment,
  its flag, its last proof and its age, and the services that use it.
- A kill switch per capability and environment, opening a turn-off pull
  request that goes first and naming the services it affects.
- An activation request that starts the existing proof path and shows where it
  is. It never activates by itself.
- `hold all` shown as status only.
- Done when: an operator turns a capability off on kore-vps from Backstage, and
  the services that used it degrade as their tickets say. The canary report
  names the window.

### Step 8: The canary gate, enforce

- Moved by the loop under [The delivery loop improves itself inside an owner charter](../../docs/decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule 5 once step 4's audit window shows no
  false positive.

## Done When

All on kore-vps, read from the canary report and GitHub:

- **No loss:** 14 consecutive daily logs, 20160 records, with no down minute
  outside declared exclusions.
- **The platform changed under it:** at least 10 flag activations on kore-vps
  in those 14 days, each with the canary report in its outcome.
- **The app changed too:** at least 10 Undercurrent releases delivered by
  `app-delivery` in those 14 days, at least one of them reverted automatically.
- **Supervision stayed low:** at most 3 owner interrupts per week for this
  plan's work.
- **Visible:** an engineer and an operator both see Undercurrent in Backstage,
  and its team has turned a capability on from there.
- **Demand-driven:** every capability request Undercurrent filed ends closed or
  carries a decision.
- **Small writers:** every ticket of this plan passed ticket review for one
  Haiku or Sonnet writer.

## Measurements to Record

These are baselines, not targets:

- Time from a merged `Service` change to a working HTTPS address, per stage:
  catalog, namespace, sync, admission, certificate, rollout, readiness.
- Time from an Undercurrent commit to the digest serving traffic.
- Time from a switch flipped in Backstage to the capability ready.
- Reverts per week, app and platform.
- Capability requests filed by Undercurrent, and how long each took to close.
- Send-backs per ticket by writer model.

## Not Goals

- Many tenants. Undercurrent is one tenant in one suborg; the multi-tenant
  horizon stays Then.
- A Backstage per tenant ([Run one Backstage and one Argo CD per tenant](../../docs/domains/portal/decisions/0041-backstage-and-argo-cd-per-tenant.md) stays proposed).
- Zero downtime through host maintenance on one node.
- A homemade portal. If anyone rejects the Backstage frontend, steps 5 to 7 are
  re-planned, not rebuilt outside Backstage.
