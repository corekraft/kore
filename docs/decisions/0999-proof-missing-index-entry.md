---
status: proposed
scope: platform
summary: This record exists only to prove that the knowledge-base check fails on a decision that has no index entry, and nobody may merge it.
date: 2026-12-22
last-verified: 2026-12-22
---

# ADR 0999: A decision with no index entry must fail the knowledge-base check

Source: [Plan 11, the agent delivery loop, § Principles](../../infra/plans/11-agent-delivery-loop.md#principles)

## Context

The knowledge-base job of the PR check runs the strict knowledge-base check on
every pull request. A decision file that docs/index.md does not list must make
that check fail. This record is a proof file. It is not a decision.

## Decision

Nobody merges this record. It stays out of docs/index.md on purpose, so that
the check reports the missing index entry.

## Consequences

The pull request that adds this record is closed after the knowledge-base job
has run and its findings are recorded on the ticket.
