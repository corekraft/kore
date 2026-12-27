---
status: accepted
summary: Each agent role has its own client, each token names the session, and an agent that acts for a person carries that person only through token exchange.
date: 2026-12-18
last-verified: 2026-12-18
---

# ADR 0310: Agents have their own identity for each role and act for a person only by token exchange

Source: [`infra/plans/26-access-and-grants.md` § Decisions](../../../../infra/plans/26-access-and-grants.md#decisions)

## Context

Agents are first-class users of Kore. Today an agent calls services with no identity of its own, so an audit cannot tell one agent from another, or an agent acting alone from an agent acting for a person. Sessions are short-lived, so an identity for each session would not last.

## Decision

- **One client for each agent role**, such as writer, judge or product lead.
- **The session name is a claim** in each token, for the audit.
- **Acting for a person** is carried only by OAuth 2.0 Token Exchange, which adds that person to the token.
- **Agent clients belong to the platform organization** and reach other organizations through grants, like any other caller.
- **MCP.** A component that accepts `agent` and publishes OpenAPI gets an MCP endpoint at the Gateway. Each tool needs the scope of its operation. A component that speaks MCP itself states it, and Kore routes it.

## Consequences

- An audit tells which role, which session and which person stood behind each agent call.
- An agent role's scopes are granted like those of any caller.
