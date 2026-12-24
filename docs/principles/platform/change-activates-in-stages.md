# A change activates in stages, each on proof

Each change to what Kore runs reaches its users in stages. Each stage needs
proof. This applies to each Kore platform component, to each app that
Kore hosts and to each agent.

Each change declares a safety pattern. The pattern keeps the new behaviour
off or hidden when the change merges. The patterns are no behaviour change,
feature flagged, dark launched, branch by abstraction, expand and contract, and
staged release. Staged release is the one pattern that does not keep the new
behaviour off at merge: a release file bump reaches kore-nonprod at merge. The
judge accepts it only while the judge-staged-release flag is on, and the flag
gates only the pattern. [A nonprod release bump declares staged-release](../../decisions/0406-a-nonprod-release-bump-declares-staged-release.md)
states this gap. The exception is open. It holds only while the flag
`judge-staged-release` is on. The points that somebody must decide first are
listed in
[A nonprod release bump declares staged-release](../../decisions/0406-a-nonprod-release-bump-declares-staged-release.md).

The first stage is to observe. The change runs and records what it does, but
it has no effect on users:

- A feature runs dark, or behind a flag that is off.
- A rule reports each action that it would refuse, and it refuses nothing. A
  rule is an admission policy, an image policy, a scan, a check, a guard or a
  judge rule.
- An agent or skill definition runs its evals. A passing eval run is the proof
  that the agent obeys its expectations
  ([Agent expectations only expand](../platform-agents/agent-expectations-only-expand.md)).

After the observe stage, a change activates in each environment on its own:
local, nonprod and prod. In each environment, the change activates for its
users in this order:

1. one user that the app names
2. a group of users that the app names
3. a percentage of the users
4. all users

For a rule, a user is an app, a namespace or a session that the rule checks.

Each stage records proof that the change was active and running for that set
of users in that environment. For an app, that proof is a runtime proof
([Try it, then observe it](../testing/try-it-then-observe-it.md)). For a rule, the proof also shows that the rule
refused no action that it must let through. The next stage comes only after
that proof. A stage can hold, or it can return to an earlier stage. If a proof
fails, the change returns to the stage before it. A return needs no proof.

The stages limit the blast radius, which is the set of users that a failure
can reach. Before the last stage, a failure reaches only the users in the
current stage. All other users keep the behaviour that they had.

For a rule, the loop moves it to enforce when its observe proof is clean. The
advisor or a challenged brief decides when a rule returns to observe. Both
decisions name these moves
([The delivery loop improves itself inside an owner charter](../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
[The owner keeps only money](../../decisions/0222-the-owner-keeps-only-money.md)).

A change that no flag can hold proves itself in a live run before it merges.
Where possible, it runs beside the version that it replaces and takes its users
in stages. A decision record names each change that must reach all users at the
same time.

Each domain names the proof and the command for its own kind of change. Only
`harness flag activate` activates a platform flag. The
[evidence-activation charter](../../domains/evidence-activation/CHARTER.md#activation-routes-and-exceptions)
gives each proof route, each exception and the rule for flag retirement.
_Audited: `flag-activation` (kb-check reports `harness flag audit`)._

Part of the [Platform principles](README.md).
