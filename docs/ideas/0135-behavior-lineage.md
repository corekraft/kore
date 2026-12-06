---
summary: A read-only why command joins existing records from a running service to its decision, and shows each missing link as unknown
hypothesis: The records that explain a running behavior mostly exist, and a read-only command that joins them can trace the behavior to its decision
expected-outcome: At least 8 of 10 live behaviors trace to an idea, an issue or an ADR with no unknown link
measurement: Run the command on 10 live behaviors chosen before the run, then count the complete traces and the unknown links by kind
safety-pattern: feature-flagged
date: 2026-12-06
issue: https://github.com/corekraft/kore/issues/3606
---

# Idea 0135: Trace a running behavior back to the decision behind it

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
