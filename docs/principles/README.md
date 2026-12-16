# Principles

Kore is a durable and safe way to run your ideas, also an app that you vibe
code. The platform makes sure that each change reaches your users safely. Each
principle serves this purpose.

The full text of each rule in [`AGENTS.md`](../../AGENTS.md), one file per
rule, grouped by section: [Platform](platform/README.md),
[Platform agents](platform-agents/README.md), [Safety](safety/README.md), [Code](code/README.md),
[Testing](testing/README.md), [Changes](changes/README.md) and
[References](references/README.md).

## How Kore evolves

Kore is its code and its principles. Both grow with what we learn, and we trim
both.

- **Grow.** A lesson that applies to more than one domain can become a
  principle.
- **Trim.** A principle goes when it no longer serves the purpose. It also goes
  when it is a mechanical rule. A charter and a check then hold that rule.

## Enforcement

_Enforced_ and _Audited_ rules are checked by `.claude/hooks/`, by the harness
hooks in `tools/harness/src/hook/` (run as
`.claude/hooks/harness.sh hook <name>`, for example `hook guard`; the bundle is
built, never committed, [The harness bundle is a build output, not a committed file](../domains/factory/decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md)), and by
`.claude/settings.json`; workflows live in `skills/`. All other rules are
guidance.
