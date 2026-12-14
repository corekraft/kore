# An agent is a first-class user

Kore serves an agent as fully as it serves a person. This applies to the
agents of Kore and to the agents of each app that Kore hosts.

- Each Kore API serves an agent and a person with the same operations: the
  CLI, the HTTP API and the MCP tools. An agent does each task that a person
  can do through an API, with no screen and no person.
- Each output has a structure that an agent can read, and each error tells
  the agent what to do next
  ([Structured output](../code/structured-output.md),
  [Errors are actionable](../code/errors-are-actionable.md)).
- An agent acts with its own identity and its own role. Its permissions are
  never more than its role needs.

Part of the [Platform agent principles](README.md).
