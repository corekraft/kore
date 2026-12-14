# Role terminals start as hc terminals

A role starts as `hc run claude --agent <role>` from its definition in `.claude/agents/`, with `KORE_ROLE`, `KORE_AGENT` and `KORE_MODEL` set so the tools can name its sender; a judge starts through `session spawn`, which hands it the kore-judge token. Read hc's own skill with `hc --skill`.

Part of the [Safety principles in `AGENTS.md`](../../../AGENTS.md).
