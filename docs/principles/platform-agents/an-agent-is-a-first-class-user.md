# An agent is a first-class user

Kore serves an agent as fully as it serves a person. This applies to the
agents of Kore and to the agents of each app that Kore hosts.

- Each Kore API serves an agent and a person with the same operations: the
  CLI, the HTTP API and the MCP tools. An agent does each task that a person
  can do through an API, with no screen and no person.
- **Structured output.** Each operation that reports state can give its result
  in a structure that an agent can read. The usage text and the docs change
  together with the operation.
- **Errors are actionable.** Each error says what is wrong and how to fix it.
  The code handles only the errors that it expects. It passes on all others.
- **Write each document for an agent.** This applies to each principle, spec,
  plan, brief, ticket and agent definition. An agent reads it with one meaning
  and no person to ask. Each document puts the action first, says each thing in
  one place and says when a step is complete. Its language is ASD-STE100
  Simplified Technical English.
- An agent acts with its own identity and its own role. Its permissions are
  never more than its role needs.

Part of the [Platform agent principles](README.md).
