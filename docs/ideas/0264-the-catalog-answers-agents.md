---
summary: The Backstage catalog answers agents through MCP: the owner of an app, its docs and what depends on it
hypothesis: The Backstage catalog answers agents through MCP: the owner of an app, its docs and what depends on it. Then an agent finds the owner and the context without asking a person.
expected-outcome: Agents get answers about owners and dependencies from the catalog, with no person.
measurement: Over two weeks, count the agent questions about owners or dependencies that the catalog answered without a person.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5488
---

# Idea 0264: The catalog answers agents

## Context

Lane: kore-api-lead. Backstage is a dogfood user of the Kore API. This idea makes its catalog readable by agents through MCP.
