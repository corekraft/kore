---
summary: A simulated builder agent tries to build, publish, share and turn off an app through the Kore API. A judge grades it on a rubric
hypothesis: A simulated builder agent with hidden needs tries to build, publish, share and turn off an app through the Kore API. A judge grades each item of a rubric. If the score is a gate on API changes, the API stays easy for agents.
expected-outcome: The eval gives a stable score for each scenario, and it refuses an API change that lowers the score.
measurement: Run the scenarios with and without the Kore MCP server and skills. Record the score and the tokens for each scenario. Check that the gate refuses an API change that lowers the score.
safety-pattern: no-behaviour-change
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5486
---

# Idea 0262: An agent-usability eval for the Kore API

## Context

Lane: kore-api-lead. It gives a number for agent ease to [MCP is the front door of the Kore API](0243-mcp-front-door-for-the-kore-api.md). It also gives a number to [A small, searchable MCP tool surface for the Kore API](0252-a-small-searchable-mcp-tool-surface.md).
