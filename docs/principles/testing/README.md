# Testing principles

How Kore proves that a change is safe for all users. Each line is the rule in
short; its link holds the full rule.

- **[Try it, then observe it](try-it-then-observe-it.md).** A passing test is not proof. An agent in an agent sandbox runs the application as an inside user and as an outside user. It records a runtime proof before the merge and at each rollout stage. The next stage starts when the agent records that proof. A restore drill is the test of a backup.
- **[Tests drive the interface](tests-drive-the-interface.md).** Write the test first. Inside a domain, a class test mocks each dependency. At its edge, a test uses what the domain exposes as another domain does, and that domain mocks the concept. Tests describe behavior: the name states the guarantee. An eval is the test of an agent.

Back to [`AGENTS.md`](../../../AGENTS.md).
