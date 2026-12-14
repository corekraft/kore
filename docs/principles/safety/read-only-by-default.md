# Read-only by default, explicit to mutate

Status, validation, and
rendering never mutate. Every mutation names its environment and configured
context, never the current one. _Enforced: `kubectl-context`,
`helm-context`._

Part of the [Safety principles in `AGENTS.md`](../../../AGENTS.md).
