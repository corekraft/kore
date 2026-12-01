---
status: accepted
scope: platform
summary: Refines ADR 0188: live proofs run on kore-vps away from the agents' load, rehearsed locally first (never live), two or three flags per bring-up, with proof slots and activation going first to the top-ranked cross-domain products.
date: 2026-11-28
last-verified: 2026-12-01
---

# ADR 0194: Live proofs run on kore-vps, top cross-domain products first

Source: [`infra/plans/18-product-lanes.md` § Live proofs on kore-vps](../../infra/plans/18-product-lanes.md#live-proofs-on-kore-vps)

Refines: [ADR 0188](../domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)

## Context

Live proofs run on kore-agents, the host that also runs every agent session.
They start only below a 1-minute load of 4.8, and the agents pushed it to 112,
so the live-proof label was held a median of 9.4 hours and a p90 of 63 hours
on 2026-11-28. No capability has reached live yet. ADR 0188 makes local the
place where proof is gathered.

## Decision

- **Live proofs run on kore-vps,** never on the host the agents run on.
- **A cheap local rehearsal comes first:** unit and integration tests and
  rendering on the agents' host, so a proof that would fail never takes the
  slot. Nothing runs live on the agents' host, and CI, which is paid, is not
  used for rehearsal.
- **Only live runs go to kore-vps.**
- **Two or three independent flags are proven per cluster bring-up,** each
  with its own recorded outcome; on a failure they are re-run one at a time.
  Flags are independent when their chains share no file and no edge and
  their rendered objects (kind, namespace, name) are disjoint. No flag takes
  a slot without a passing rehearsal at the same head commit.
- **Proof slots and activation go first to the one or two top-ranked
  cross-domain products,** so something finishes while the other products keep building
  behind flags.
- **Blast radius:** while nothing real runs on kore-vps, proofs run on the
  platform itself. Once something does, they move to a throwaway k3s on the
  host or a sandbox suborg. Something real runs from the first of: a real
  app's flag activated on kore-vps; data on kore-vps that git, GHCR or a
  backup cannot recreate ([ADR 0156](0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md));
  or a public name or certificate served from it. The rehearsal k3s is built
  ahead, behind a flag, so the switch does not stall proofs.

## Consequences

- A clearance from a kore-vps proof serves where ADR 0188 used local proof,
  which is clearing non-local environments only. A flag still turns on in
  `local` only after its own recorded local run, which can happen on the
  owner's machine but never on the agents' host;
  AGENTS.md's "It just works" wording changes in the same change that moves
  the proofs, not before.
- kore-agents keeps the agents, and its load no longer gates proofs.
- One proof runs at a time on kore-vps, as today.

## Refinement, 2026-12-01: one serial live runner on kore-agents until kore-vps accepts deploys

Until kore can deploy onto kore-vps (#1404), live runs go to one live runner
on kore-agents, the owner's choice of 2026-12-01 under
[plan 19](../../infra/plans/19-capability-tiers.md). The tailnet blocks agents
from kore-vps, so no agent can run a proof there today, and every tier 1 and
tier 2 live run would otherwise have no place to run. The load that made this
ADR move proofs off kore-agents came from many agent sessions running beside
them; plan 19 runs one building agent and one runner, and the runner takes one
live run at a time. The rest of this decision holds: a passing local rehearsal
at the same head comes first, and each run records its own outcome. Once #1404
lands, live runs move to kore-vps as decided above.
