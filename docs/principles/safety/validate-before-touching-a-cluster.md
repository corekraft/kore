# Validate before touching a cluster

Schema-check config up front so
failures are deterministic and precede any mutation. Config files stay
JSON-compatible YAML, parsing without extra dependencies.

Part of the [Safety principles in `AGENTS.md`](../../../AGENTS.md).
