# Platform agent principles

How Kore serves agents, and how it delivers agent definitions. Each line gives
the rule in short, and its link holds the full rule.
A hook checks each rule marked _Enforced_ or _Audited_. The other rules are
guidance ([Enforcement](../README.md#enforcement)).

- **[An agent is a first-class user](an-agent-is-a-first-class-user.md).** Each Kore API serves an agent and a person with the same operations, through the CLI, the HTTP API and the MCP tools. Structured output: an agent can read each report of state. Errors are actionable: each error says what is wrong and how to fix it. Write each document for an agent, in ASD-STE100. An agent acts with its own identity and role.
- **[Agents work with agents through recorded requests](agents-work-with-agents.md).** An agent gives work to another agent through a recorded request and reads the recorded result. A message is never an approval.
- **[No agent leads the work](no-agent-leads-the-work.md).** Each piece of work is the turn of one new agent, and the finish of one turn starts the next. The same agent proves that the application ran, closes its ticket and sets each status to the true state.
- **[Agent expectations only expand](agent-expectations-only-expand.md).** Each definition that a model runs (an agent, a skill, a job or a function) has a version, a pin and evals. A change adds expectations and never weakens one. An expectation goes only when the owner drops its rule. The definition changes to obey them.

Back to [`AGENTS.md`](../../../AGENTS.md).
