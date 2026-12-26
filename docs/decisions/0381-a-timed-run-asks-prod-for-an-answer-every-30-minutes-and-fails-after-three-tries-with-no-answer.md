---
status: accepted
scope: platform
summary: The public tiles address of prod is asked every 30 minutes, three tries make one run, and a timeout, a connection failure or a 5xx status counts as no answer.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0381: A timed run asks prod for an answer every 30 minutes and fails after three tries with no answer

Source: [`infra/plans/24-undercurrent-cockpit.md`](../../infra/plans/24-undercurrent-cockpit.md)

Refines: [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md)

## Context

The cockpit decision describes a daily check from a hosted runner that probes the public address of prod and writes one line. [feat(ci): check the public Undercurrent address daily from a hosted runner](https://github.com/corekraft/kore/issues/5802) decides that check. [feat(ci): the Undercurrent outside check is behind undercurrent.outside-check, off, and its probe writes the daily line to the job summary](https://github.com/corekraft/kore/pull/8748) adds it behind a flag that is off in every environment. No daily check runs until that pull request merges and the owner turns the flag on. A daily check cannot tell the owner that prod stops answering between two checks.

A timed GitHub run fills that gap. GitHub can send a failure mail when a scheduled run fails, and [A timed GitHub run fails when prod does not answer](https://github.com/corekraft/kore/issues/8706) stays open until it holds proof that the mail arrives. The run reads the public address that [cockpit-factory-post](../../.github/workflows/cockpit-factory-post.yml) already reads, so it needs no secret.

## Decision

The workflow prod-answer-check runs every 30 minutes on the default branch. Each run makes up to three tries against the public tiles address of prod. A try counts as no answer when it times out, cannot connect, or gets a 5xx status. Any other status counts as an answer, so a 4xx status or a redirect passes. A run passes at the first answer, and it fails only after three tries with no answer.

The run uses no secret. The script's own log lines name no address, and the address is public. The run is not a required check.

## Consequences

- A stop of prod shows as a failed run at the first scheduled run after the stop. The 30 minutes is the schedule interval, not a bound: GitHub can delay or drop a scheduled run. GitHub can then send its failure mail. No run has proven that yet.
- The daily check is the subject of the decision and the pull request named in the Context. This run does not replace it. No daily check runs until that pull request merges and the owner turns the flag on.
- The rule for a timeout differs from [cockpit-factory-post](../../.github/workflows/cockpit-factory-post.yml), which reads a timeout as unknown. This run reads a timeout as down, as [A timed GitHub run fails when prod does not answer](https://github.com/corekraft/kore/issues/8706) asks.
- The interval, the three tries and the 5xx rule are changed by a new ADR, not by an edit of the workflow alone.
