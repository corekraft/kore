# Code principles

How code is shaped in `tools/kore` and `tools/harness`. Each line is the rule in short; its link holds the full rule.
Rules marked _Enforced_ or _Audited_ are checked by a hook; the rest are
guidance ([Enforcement](../README.md#enforcement)).

- **[Minimal dependencies](minimal-dependencies.md).** The CLI uses the Node standard library; a runtime dependency is an architectural decision.
- **[Strict types](strict-types.md).** Use the strictest practical compiler mode; work with it, not around it.
- **[Code domains own their boundaries](code-domains-own-their-boundaries.md).** Each code domain exposes a small public surface; depend on it, not on internals.
- **[Side effects behind an interface](side-effects-behind-an-interface.md).** External processes run through one injectable runner.
- **[Errors are actionable](errors-are-actionable.md).** Say what's wrong and how to fix it; handle only expected errors.
- **[Structured output](structured-output.md).** Commands that report state offer machine-readable output; usage text and docs stay in step.
- **[Code and config carry no comments](no-comments.md).** Names, types and tests carry intent. _Enforced: `lint:comments`._
- **[Formatting and lint are not up for debate](formatting-and-lint.md).** Automated on commit; warnings fail the build; format by hand with `mise run format <files>`. _Enforced: `no-verify`, post-edit feedback hook._

Back to [`AGENTS.md`](../../../AGENTS.md).
