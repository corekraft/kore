# Safety principles

What a session may change, and who decides. Each line is the rule in short; its link holds the full rule.
Rules marked _Enforced_ or _Audited_ are checked by a hook; the rest are
guidance ([Enforcement](../README.md#enforcement)).

- **[Agents have full autonomy, except for money](agents-have-autonomy-except-for-money.md).** Agents decide and act on their own inside the guardrails. An agent asks the owner, who pays, before an action that adds cost. One recorded exception is stricter: the delete of an agent sandbox with a sign-in or work, or in doubt, also needs the owner's yes.
- **[Data outlives its workload](data-outlives-its-workload.md).** An app's claims live in a resources release apart from its workload release. Data is kept by default, and only an explicit purge deletes it.
- **[Restore drills prove each backup](restore-drills-prove-each-backup.md).** Agents have autonomy over data because Kore can bring it back. A gate refuses to delete or overwrite data that has no restorable backup.
- **[Every operation is safe to retry](every-operation-is-safe-to-retry.md).** Each operation is idempotent: Kore computes the next step from stored state. A late retry never undoes a newer change.

Back to [`AGENTS.md`](../../../AGENTS.md).
