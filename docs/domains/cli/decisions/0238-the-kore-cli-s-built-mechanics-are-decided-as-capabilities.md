---
status: accepted
summary: The Kore CLI's seven built mechanics each make one promise to an operator, and this record decides those promises without changing the code.
date: 2026-12-09
last-verified: 2026-12-09
---

# ADR 0238: The Kore CLI's built mechanics are decided as capabilities

Source: [`infra/plans/19-capability-tiers.md` § The Owner-Item Route](../../../../infra/plans/19-capability-tiers.md#the-owner-item-route)

## Context

The [Kore CLI charter](../CHARTER.md) lists seven mechanisms as built and not
yet decided: the command table, structured output, the named context for a
mutation, the environment lock, the operation journal, the injectable runner
and doctor. No accepted record decides them, so the status command refuses
them as capabilities. Issue
[Decide the Kore CLI's built capabilities: command table, output, contexts, lock, journal, runner and doctor](https://github.com/corekraft/kore/issues/2522)
asks for the decision. The advisor's decision on
[Decision: Should one new ADR, homed in the cli domain, record the Kore CLI's seven built mechanics (command table, structured output, named context for mutations, environment lock, operation journal, injectable runner and doctor) as accepted, so that each becomes a `flag: none` capability in docs/domains/cli/CAPABILITIES.md?](https://github.com/corekraft/kore/issues/3239)
chose one new record for all seven, with five limits: it records only the
promise each mechanic makes to an operator; it cites the accepted records that
already decide two of them and changes neither; it words the lock as the
cluster-name record does; it decides neither the runner's watchdog nor the
recovery of a dead owner's lock; and it supersedes no accepted record.

Two accepted records already decide parts of this. [Worktrees sharing a cluster share its locks, tags and forward](../../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)
decides the environment lock's wait and refusal. [Restart readiness and transient kubectl retry](../../catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md)
decides the retry of transient kubectl mutations. [Give each upstream tool one responsibility](../../../decisions/0002-tool-responsibility-boundaries.md)
decides that the CLI composes upstream tools and never takes over their
concerns, and [Implement `kore` as a Node.js TypeScript executable](0001-kore-typescript-cli.md)
decides the executable and its JSON-compatible configuration. This record does
not restate them.

## Decision

Each mechanism below becomes a capability in [CAPABILITIES.md](../CAPABILITIES.md)
with `flag: none` and this record in its `decided-by`. Each states the promise
the code keeps on main, when this record was written. Timeouts, backoff values
and recovery methods stay in the code.

- **Command table.** Every command is one entry in the table in
  `tools/kore/src/cli/commands.ts`, and the entry names the actions that
  mutate. An action the entry does not list is refused before any lock or
  journal entry is written. The operations-docs spec checks that every command
  and flag the operator pages name appears in the usage text. The rule is in
  [AGENTS.md](../../../principles/code/README.md), Structured output.
- **Structured output.** A command that reports state prints one JSON value
  when it is given `--json`, in place of its text. `doctor`, `validate`,
  `status` and `journal` report state this way.
- **Named context for a mutation.** A mutating action needs `--environment`,
  and the command is refused without it. The mutation runs under that
  environment's lock, and its journal entry records the overlay's configured
  kube context. The rule that a mutation names its configured context, never
  the current one, is in [AGENTS.md](../../../principles/safety/README.md), Read-only by
  default, explicit to mutate.
- **Environment lock.** One mutation at a time per cluster. A mutation takes the
  lock keyed by the cluster name, waits for a live holder, and then refuses
  naming it. An environment with no cluster is keyed by its own name. The wait
  and the refusal are decided by the
  [worktrees record](../../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md),
  which this record cites.
- **Operation journal.** Each mutating operation is appended to the
  environment's journal, with secret-looking arguments redacted. `kore journal`
  reads it back, and an operation that started and never ended reads as
  interrupted.
- **Injectable runner.** A command runs its external tools through one runner
  interface, so a unit test can run a command with a fake runner and start no
  process. Transient kubectl mutations are retried in that layer, as the
  [restart readiness record](../../catalog-engine/decisions/0065-restart-readiness-and-transient-kubectl-retry.md)
  decides.
- **Doctor.** `kore doctor` reports the host's tools and the environment's
  prerequisites and run-time values. It is read-only: each check reads a
  version or a listing. It exits 1 when a check fails.

Not decided here: the runner's watchdog, the request timeout and backoff
values, and the recovery of a dead owner's environment lock. Each stays in the
code, and a later record decides it when one is filed.

## Consequences

- The seven capabilities read `decided`, not `built`. A `flag: none` capability
  reads `built` only when a merged `shape:impl` item closes it, and this record
  files none.
- This record supersedes no accepted record and changes none of them.
- Gaps on main, which this record states and does not fix:
  - The registry's port-forward in `tools/kore/src/images/registry.ts` is
    spawned directly, not through the runner. The injectable-runner promise
    covers the other external calls a command makes, not that one.
  - A journal that cannot be written makes the command warn and continue; the
    operation is not stopped.
  - The doctor check of credentials names no fix when it fails.
- The per-call rule for each kubectl and Helm call is AGENTS.md's, and its own
  guards enforce it. This record decides only that a mutating action names its
  environment and journals its configured context.
- A later change to one of these promises changes its row in
  [CAPABILITIES.md](../CAPABILITIES.md). A change that reverses one needs a
  superseding record.
