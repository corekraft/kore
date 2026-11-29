---
status: accepted
summary: Refines ADR 0188: live proofs run on kore-vps away from the agents' load, rehearsed locally first (never live), two or three flags per bring-up, with proof slots and activation going first to the top-ranked cross-domain products.
date: 2026-11-28
last-verified: 2026-11-28
---

# ADR 0194: Live proofs run on kore-vps, top cross-domain products first

Source: [`infra/plans/18-product-lanes.md` § Live proofs on kore-vps](../../infra/plans/18-product-lanes.md#live-proofs-on-kore-vps)

Refines: [ADR 0188](0188-local-proof-clears-a-flag-for-every-non-local-environment.md)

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
- **Proof slots and activation go first to the one or two top-ranked
  cross-domain products,** so something finishes while the other products keep building
  behind flags.
- **Blast radius:** while nothing real runs on kore-vps, proofs run on the
  platform itself. Once something does, they move to a throwaway k3s on the
  host or a sandbox suborg.

## Consequences

- A clearance from a kore-vps proof serves where ADR 0188 used local proof;
  AGENTS.md's "It just works" wording changes in the same change that moves
  the proofs, not before.
- kore-agents keeps the agents, and its load no longer gates proofs.
- One proof runs at a time on kore-vps, as today.
