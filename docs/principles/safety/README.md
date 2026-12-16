# Safety principles

What a session may change, and who decides. Each line is the rule in short; its link holds the full rule.
Rules marked _Enforced_ or _Audited_ are checked by a hook; the rest are
guidance ([Enforcement](../README.md#enforcement)).

- **[Agents have full autonomy, except for money](agents-have-autonomy-except-for-money.md).** Agents decide and act on their own inside the guardrails. An agent asks the owner, who pays, before an action that adds cost.
- **[Read-only by default, explicit to mutate](read-only-by-default.md).** Status, validation and rendering never mutate; every mutation names its environment and context. _Enforced: `kubectl-context`, `helm-context`._
- **[Destruction requires consent, data destruction requires more](destruction-requires-consent.md).** Confirm destructive operations; retained data needs a second opt-in. Append-only records are written only through their owning script. _Enforced: `destructive`, deny rules. Audited: `append-only`._
- **[Data outlives its workload](data-outlives-its-workload.md).** An app's claims live in a resources release apart from its workload release. Data is kept by default, and only an explicit purge deletes it.
- **[Idempotent and resumable](idempotent-and-resumable.md).** Reconciliation reruns safely; mutations are serialized per environment.
- **[Validate before touching a cluster](validate-before-touching-a-cluster.md).** Schema-check config before any mutation; config stays JSON-compatible YAML.
- **[Role terminals start as hc terminals](role-terminals-start-as-hc-terminals.md).** A role starts as `hc run claude --agent <role>`; a judge starts through `session spawn`.
- **[Every agent message names its sender](every-agent-message-names-its-sender.md).** A message between sessions carries hc's tag; a GitHub text a harness command writes starts with a `sender:` line. Neither is approval.
- **[Close only your own terminals](close-only-your-own-terminals.md).** A session closes only the terminals it created, except in the scheduled reboot window.

Back to [`AGENTS.md`](../../../AGENTS.md).
