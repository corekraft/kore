# Formatting and lint are not up for debate

Automated on commit; warnings
fail the build. Format by hand with `mise run format <files>`, the pinned
version, never a bare `npx prettier`. _Enforced: `no-verify`, post-edit feedback hook._

Part of the [Code principles in `AGENTS.md`](../../../AGENTS.md).
