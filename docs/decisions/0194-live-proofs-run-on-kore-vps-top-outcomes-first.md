---
status: accepted
scope: platform
summary: Refines "Local proof clears a flag for every non-local environment": live proofs run on kore-vps away from the agents' load, rehearsed locally first (never live), two or three flags per bring-up, with proof slots and activation going first to the top-ranked cross-domain products.
date: 2026-11-28
last-verified: 2026-12-05
---

# ADR 0194: Live proofs run on kore-vps, top cross-domain products first

Source: [`infra/plans/18-product-lanes.md` § Live proofs on kore-vps](../../infra/plans/18-product-lanes.md#live-proofs-on-kore-vps)

Refines: [Local proof clears a flag for every non-local environment](../domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)

Refined by: [A vps flag may turn on by the merge that is its live run](0239-a-vps-flag-may-turn-on-by-the-merge-that-is-its-live-run.md)

## Context

Live proofs run on kore-agents, the host that also runs every agent session.
They start only below a 1-minute load of 4.8, and the agents pushed it to 112,
so the live-proof label was held a median of 9.4 hours and a p90 of 63 hours
on 2026-11-28. No capability has reached live yet. [Local proof clears a flag for every non-local environment](../domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md) makes local the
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
  backup cannot recreate ([The box is rebuilt from git, GHCR and backups under a recovery hold](0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md));
  or a public name or certificate served from it. The rehearsal k3s is built
  ahead, behind a flag, so the switch does not stall proofs.

## Consequences

- A clearance from a kore-vps proof serves where [Local proof clears a flag for every non-local environment](../domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md) used local proof,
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
the [Capability Tiers Plan](../../infra/plans/19-capability-tiers.md). The tailnet blocks agents
from kore-vps, so no agent can run a proof there today, and every tier 1 and
tier 2 live run would otherwise have no place to run. The load that made this
ADR move proofs off kore-agents came from many agent sessions running beside
them; the [Capability Tiers Plan](../../infra/plans/19-capability-tiers.md) runs one building agent and one runner, and the runner takes one
live run at a time. The rest of this decision holds: a passing local rehearsal
at the same head comes first, and each run records its own outcome. Once #1404
lands, live runs move to kore-vps as decided above.

## Refinement, 2026-12-05: the flag-off comparison leaves out the fields two renders of main vary in

The rehearsal compares the flag-off render with main's render. The upstream
grafana chart generates a random admin password, so the `checksum/secret`
annotation on the Deployment `observability/grafana` differs between two
renders of one commit, and an exact comparison could never pass. The advisor
decided this on #3318 (proof-comparison-design,
[comment](https://github.com/corekraft/kore/issues/3318#issuecomment-7431464075),
2026-12-05): the flag-off comparison leaves out the exact fields that differ
between two renders of main.

The rehearsal renders main twice, from one checkout and with the same locks.
The flag-off comparison leaves out only the exact fields that differ between
those two renders of main: a leaf value present at the same path of the same
object in both renders of main and in the flag-off render. The set is derived
again on each rehearsal, never cached or kept as an allow list. An added,
missing or moved object, an added or missing key, or a changed list length is
never left out: between the two renders of main or against the flag-off render,
it fails the rehearsal. The output and the evidence record name each left-out
field by object and field path, never by value.

Limit: a field left out is not checked. A change to its value between the
flag-off render and main does not show in this comparison. The compared files
have Secret data redacted, so a change to the grafana Secret's values would not
show while `checksum/secret` is left out. That checksum is random on every
render today, so an exact comparison could not detect such a change now either.

The contract profile of `pr evidence`, which also compares offline renders, is
not covered by this refinement.

## Refinement, 2026-12-08: live runs go only to kore-vps, never to kore-agents

The owner decided on 2026-12-08 that live runs happen only on kore-vps. The
local cluster used CPU that the agents need. The owner wrote:

> modify the instructions. I think it becomes a bottleneck Because of the CPU. I think it should only be live against core VPS. And then we continue delivering changes on Core VPS.

This ends the 2026-12-01 exception above. No live run runs on kore-agents, and
no cluster starts there. The tailnet blocks agents on kore-agents from
kore-vps. No agent works around that block.

- **Where a live run runs.** Only on kore-vps. The main session on the Mac runs
  each command against kore-vps, one at a time. A lane queues a kore-vps run
  with the `live-proof` label and the line `Environment: vps`. The live runner
  of the [Capability Tiers Plan](../../infra/plans/19-capability-tiers.md) on
  kore-agents ends.
- **Who runs a live proof and records its outcome.** The main session on the
  Mac runs each command against kore-vps, one at a time, records each outcome
  with `harness outcome record`, and then removes `live-proof`. There is no
  live-proof writer, and the live runner has no successor on kore-agents. The
  owner did not decide this; the owner decided only where a run happens. The
  advisor decided it on 2026-12-09 in
  [the scope ruling](https://github.com/corekraft/kore/issues/3958#issuecomment-7539211293).
  This holds until a later decision names another runner, and a revert undoes
  it. It grants no permission to turn on a flag.
- **A live proof waits** on [Deliver kore onto the vps environment](https://github.com/corekraft/kore/issues/1404).
- **Offline rehearsals and unit tests stay.**

## Refinement, 2026-12-10: a cluster-free replay on files can prove a harness flag in local

The words "never on the agents' host" in this decision, and in the 2026-12-08
refinement above, are about live runs on a cluster. A replay on files can prove
a harness flag in local, on the agents' host. Such a replay runs only harness
code. It starts no cluster, no container and no deployment.

The reason is the ban's own reason. The ban exists because a local cluster takes
CPU that the agents need. A replay that starts no cluster takes none of it, and
a cluster run would prove nothing more about this harness code.

The advisor decided this on 2026-12-10, in
[the proof-method decision](https://github.com/corekraft/kore/issues/4290#issuecomment-7575092552),
for the replay of [Prove proof-run-gate in local and record the outcome](https://github.com/corekraft/kore/issues/4290).
The replay's record keeps these rules:

- **Source live-run.** Activation takes no replay source. The record's evidence
  says that the run was a replay on the agents' host with no cluster, and it
  names that host and the commit.
- **Each input named.** The evidence names each input that the replay made
  or injected. The test records count as inputs too.
- **A throwaway clone.** The gate is on only in a throwaway clone. The clone's
  own harness bundle runs, with `KORE_ROOT` unset or set to the clone, so no
  test event reaches the shared ledger. No test record leaves the clone.
- **Both results or none.** If the replay does not show both the refusal and
  the acceptance, record the outcome as refuted or inconclusive. Do not
  activate the flag.

The reading covers a replay of this kind only. It permits no cluster, container
or deployment on the agents' host, and no live run there. The
[Evidence and activation charter](../domains/evidence-activation/CHARTER.md)
carries the same line.
