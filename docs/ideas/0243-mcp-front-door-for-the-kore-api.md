---
summary: Each Kore API operation is an MCP tool. The console calls the same tools, so agents and people share one surface
hypothesis: Each Kore API task is an MCP tool, and the console calls the same tools. Then an agent can do each task that a person can do in the console.
expected-outcome: Each task in the operation catalog has an MCP tool, and the console makes no call that is not an MCP tool call.
measurement: Compare the list of console actions with the MCP tool list that the operation catalog generates; count the actions with no tool.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5436
---

# Idea 0243: MCP is the front door of the Kore API

## Context

It refines decision 6 of [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190). That decision has one operation catalog that makes the CLI, the MCP tools and the REST endpoints. This idea makes the MCP tools the main surface, and the console a client of them. Lane: kore-api-lead.

Addition: each operation in the operation catalog declares itself read-only or destructive. Each operation can also limit which agents or models can call it.
