---
summary: The Kore API MCP server offers a tool search and a script mode, so an agent does not load every tool schema
hypothesis: The Kore API MCP server offers a tool search and a script mode that runs several tool calls as one script. Then an agent uses fewer tokens and fewer turns.
expected-outcome: For ten standard agent tasks, tokens and turns go down with the tool search and the script mode.
measurement: Run ten standard agent tasks against the Kore API with and without the tool search and the script mode. Count the tokens and the turns of each run.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5460
---

# Idea 0252: A small, searchable MCP tool surface for the Kore API

## Context

Lane: kore-api-lead. It extends [MCP is the front door of the Kore API](0243-mcp-front-door-for-the-kore-api.md). When the operation catalog grows, a list of all tool schemas costs each agent tokens.
