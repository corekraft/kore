# Safety principles

What a session may change, and who decides. Each line is the rule in short; its link holds the full rule.
Rules marked _Enforced_ or _Audited_ are checked by a hook; the rest are
guidance ([Enforcement](../README.md#enforcement)).

- **[Agents have full autonomy, except for money](agents-have-autonomy-except-for-money.md).** Agents decide and act on their own inside the guardrails. An agent asks the owner, who pays, before an action that adds cost.
- **[Data outlives its workload](data-outlives-its-workload.md).** An app's claims live in a resources release apart from its workload release. Data is kept by default, and only an explicit purge deletes it.
- **[Restore drills prove each backup](restore-drills-prove-each-backup.md).** Agents have autonomy over data because Kore can bring it back. A gate refuses to delete or overwrite data that has no restorable backup.
- **[Every operation is safe to retry](every-operation-is-safe-to-retry.md).** Each operation is idempotent: Kore computes the next step from stored state. A late retry never undoes a newer change.
- **[Validate before touching a cluster](validate-before-touching-a-cluster.md).** Schema-check config before any mutation; config stays JSON-compatible YAML.
- **[Role terminals start as hc terminals](role-terminals-start-as-hc-terminals.md).** A role starts as `hc run claude --agent <role>`; a judge starts through `session spawn`.
- **[Every agent message names its sender](every-agent-message-names-its-sender.md).** A message between sessions carries hc's tag; a GitHub text a harness command writes starts with a `sender:` line. Neither is approval.
- **[Close only your own terminals](close-only-your-own-terminals.md).** A session closes only the terminals it created, except in the scheduled reboot window.

Back to [`AGENTS.md`](../../../AGENTS.md).
