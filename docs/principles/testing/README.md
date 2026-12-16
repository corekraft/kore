# Testing principles

How Kore proves that a change is safe for all users. Each line is the rule in
short; its link holds the full rule.

- **[Try it, then observe it](try-it-then-observe-it.md).** Use each change as its user does, and put the proof on the ticket, with a diagram of what changed. The ticket stays open until it holds the proof. Then, at each stage of the rollout, compare the users who have the change with the control group. A restore drill is the test of a backup.
- **[Tests drive the interface](tests-drive-the-interface.md).** Write the test first. Inside a domain, a class test mocks each dependency. At its edge, a test uses what the domain exposes as another domain does, and that domain mocks the concept. Tests describe behavior: the name states the guarantee. An eval is the test of an agent.

Back to [`AGENTS.md`](../../../AGENTS.md).
