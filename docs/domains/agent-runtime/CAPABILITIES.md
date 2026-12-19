---
status: active
summary: The capabilities the agent runtime offers. None is listed yet. Each enters when the first ticket names it.
last-verified: 2026-12-19
capabilities: []
---

# Agent runtime capabilities

A capability enters this file when the first ticket names it, with its slug and
its state, as
[A product is long-lived and has one lane, and each ticket names one capability](../../decisions/0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md)
requires. No ticket names one yet.

## Not yet a capability

Each entry is decided by
[Agents run in throwaway smolvm agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../decisions/0316-agents-run-in-throwaway-smolvm-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md).

- **Agent sandboxes**: start, get, list and stop, through the API.
- **The warm pool**.
- **Steering through Herdr**: an hc in each agent sandbox and the sync on the owner's
  Mac.
- **The archive**: the transcript and the OpenTelemetry data of each session.
