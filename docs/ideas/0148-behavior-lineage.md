---
summary: A read-only why command shows cause and effect, from a running behavior back to its decision, and from a flag or setting change to what it changed
hypothesis: The records that explain a running behavior mostly exist, and a read-only command that joins them can trace the behavior to its decision
expected-outcome: At least 8 of 10 live behaviors trace to an idea, an issue or an ADR with no unknown link
measurement: Run the command on 10 live behaviors chosen before the run, then count the complete traces and the unknown links by kind
safety-pattern: feature-flagged
date: 2026-12-06
issue: https://github.com/corekraft/kore/issues/3606
---

# Idea 0148: Trace a running behavior back to the decision behind it

**Shape:** dev-tooling

## What to build

Add a read-only command, `kore why <service>`. It follows this chain:

1. The running service, its image digest and its flag state
2. The commit, the pull request and the judge
3. The proof and the flag activation
4. The idea, the issue or the ADR
5. The agent session and its model

The command reads existing records only. It shows a missing link as `unknown` and never guesses one. It names the environment and the configured context.

The name is lineage, because the glossary already gives provenance a narrower meaning.

## Cause and effect

The owner added this on 2026-12-08: lineage shows cause and effect. The chain above goes back from a behavior to its cause. The command must also go forward, from a change to its effects.

- **The cause** is a change event: a flag activation, a flag retirement, a changed environment setting or a new image digest. The event has a time, an environment and a commit.
- **The effect** is what changed after it in that environment: the resources that rolled out, their health, and the alerts and the metrics that moved.
- **The link** has a type. `recorded` means that a record joins the cause and the effect, such as the rollout of the commit. `after` means only that the effect came later in time. The command never shows an `after` link as a proven cause.

Acceptance criteria:

- [ ] For one flag activation, the command lists the resources that changed because of it.
- [ ] For one changed environment setting, the command gives the same list.
- [ ] From one of those resources, the command goes back to the same change event.
- [ ] If two changes are in the same rollout, the command shows the two changes and does not select one.

## Related idea

[Per-environment settings are a platform capability](0147-per-environment-settings.md) gives this command a second source. A behavior comes from the code, from a flag or from an environment setting. The command shows which one, and for a setting it shows the value, the commit and the decision.

Flags are temporary after the decision to [retire a feature or harness flag as soon as it is proven in local](https://github.com/corekraft/kore/issues/3894). A retired flag has no flag state. The command then follows the `flag.retired` event and the retirement pull request to the proof.

## Growth requirements

The owner set three requirements on 2026-12-06: lineage must be compressible, retrievable and durable. The stage ledger shows why. It reached 178 MB in three weeks, and one filtered read took 18 seconds. Two failures came from this: [the decision schedule could not finish](https://github.com/corekraft/kore/issues/3366), and [decision commands took 28 minutes](https://github.com/corekraft/kore/issues/3368).

- **Compressible:** a link record is small and has a fixed shape. The archive command compresses closed segments without loss. A link keeps the hash of its raw evidence, so the evidence can move to colder storage.
- **Retrievable:** a lookup by digest, commit, flag or pull request uses an index and never scans the full history. A command can rebuild the index from the segments.
- **Durable:** each closed segment holds the hash of the segment before it. A copy of each closed segment is off the host, and a restore test proves the copy.

Acceptance criteria:

- [ ] A trace takes less than 1 second on a synthetic history of 10 million links.
- [ ] A trace gives the same result before and after the archive command compresses its segments.
- [ ] With the host's copy deleted, a restore from the off-host copy gives the same traces.

Trace the 10 behaviors by hand first, then decide the record format. The result shows which links the format needs.

## Files

- `tools/kore/src/`

## Rank

This idea unblocks no product in `docs/domains/ranking.yaml`, so its computed score is 0. It goes in tier 9, the unscored backlog tier.

## Follow-ups, not filed

| Follow-up                                                                              | Serves            | Score                       | Rank   |
| -------------------------------------------------------------------------------------- | ----------------- | --------------------------- | ------ |
| Put the digest, commit and flag state on spans and logs                                | ship-an-app       | 26 if it inherits that rank | tier 6 |
| Hash-chain the ledger and journals, with a signed copy of the latest hash off the host | no ranked product | 0                           | tier 9 |
| Record what wrote each row of app data                                                 | no app has asked  | none                        | paused |
