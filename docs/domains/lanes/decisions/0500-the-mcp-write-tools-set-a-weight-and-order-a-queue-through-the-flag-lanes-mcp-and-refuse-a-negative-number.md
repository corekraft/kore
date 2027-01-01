---
status: accepted
scope: domain
summary: The MCP write tools set_weight and order_queue run through the flag lanes-mcp, which carries the criteria of lanes-weights because the tools change weights and queues. The tools refuse a weight or version below 0 and a leaf below 1, and the refusal names the field and its fix.
date: 2027-01-01
last-verified: 2027-01-01
---

# The MCP write tools set a weight and order a queue through the flag lanes-mcp and refuse a negative number

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): the MCP tools to set a weight and order a queue](https://github.com/corekraft/kore/issues/7491)

## Context

The MCP server of Lanes holds two write tools. `set_weight` sends
`PUT /weights/{product}` and `order_queue` sends `PUT /queues/{product}`. The
tools register only while the flag `lanes-mcp` is on. That flag had only the
criterion of a read run, but the write tools change weights and queues.

The argument checks of the write tools accepted a number below zero, while
their refusal text asked for a whole number of zero or more. The argument
check of `leaves` accepted an issue number below 1.

## Decision

- `set_weight` and `order_queue` are the write path of the MCP server through
  the flag `lanes-mcp`.
- The flag `lanes-mcp` carries every criterion of `lanes-weights` because its
  write tools change weights and queues. It keeps its read-run criterion. This
  change adds no flag and changes no gate.
- A weight or version below 0 is refused before any API call. A leaf below 1
  is refused before any API call.
- The refusal names the field and the fix.

## Reason

- A tool that changes weights and queues has the same risks as the routes of
  `lanes-weights`. The flag that registers the tool carries the criteria of
  the flag that guards those routes.
- A negative weight, version or leaf has no meaning in Lanes. Refusing it
  before the API call keeps the caller from a refused write and names the
  field and its fix.

## Consequences

- A call with a weight below 0, a version below 0 or a leaf below 1 sends no
  API call, and the refusal names the field and the fix.
- The flag `lanes-mcp` stays off until the criteria of both the read path and
  the write path hold.
