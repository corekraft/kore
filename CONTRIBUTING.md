---
status: active
summary: The rule that code and config carry no comments, with its scope, its exemptions, the check that enforces it and the identity check that stands in for a live run, and the written forms of a canonical name.
last-verified: 2026-12-01
---

# Contributing

[AGENTS.md](AGENTS.md) holds the principles for working here. This file holds
the rule on code text and the written forms of a canonical name.

## Code and config carry no comments

Names, types and tests carry intent. The why lives in domain docs and ADRs, in
the domain's own terms; code does not link to them. A charter's `owns` globs map
a file to its domain.

Decided in [Code and config carry no comments](docs/decisions/0204-code-and-config-carry-no-comments.md),
planned in the [No Code Comments Plan](infra/plans/20-no-code-comments.md).

- A [Comment](docs/domains/factory/GLOSSARY.md#code-text) is any text the
  language ignores that a writer could use to record a justification. Doc
  comments (JSDoc) and lint or type suppressions are comments.
- A suppression moves into its tool's config file, or the code is fixed.
- A [Directive](docs/domains/factory/GLOSSARY.md#code-text) is the only ignored
  text a file may carry: a shebang, or a Dockerfile `# syntax=` line. It holds no
  free text.
- A string a tool reads is data, not a comment: a config `reason` field, a YAML
  block scalar's content, a `.j2` line outside `{# #}`.
- Markdown is out of scope, HTML comments and code fences included.

### Scope

Every tracked file in the table, by the rule named.

| Files                                                                                                                      | Rule                                                      |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `*.ts`, `*.mts`, `*.cts`                                                                                                   | ast-grep TypeScript                                       |
| `*.tsx`                                                                                                                    | ast-grep Tsx                                              |
| `*.js`, `*.mjs`, `*.cjs`                                                                                                   | ast-grep JavaScript                                       |
| `*.kt`, `*.kts`                                                                                                            | ast-grep Kotlin                                           |
| `*.sh`, and extensionless scripts with a shell shebang (`tools/kore/.husky/*`, `infra/hosts/vps/**/files/*`)               | ast-grep Bash, through `languageGlobs`                    |
| `*.tf`, `*.hcl`                                                                                                            | ast-grep Hcl                                              |
| `*.yaml`, `*.yml` outside `**/templates/**`                                                                                | ast-grep Yaml                                             |
| `*.json`, `.manifest` (OPA bundles)                                                                                        | ast-grep Json                                             |
| Helm `**/templates/**`, `*.tpl`, `*.gotmpl`                                                                                | line-start: `#`, `{{/*`, `{{- /*`, outside a block scalar |
| `Dockerfile*`, `*.rego`, `*.conf`, `.gitignore`, `.prettierignore`, `.dockerignore`, `.helmignore`, `.trufflehog-exclude*` | line-start: `#`                                           |
| `*.j2`                                                                                                                     | line-start: `{#`                                          |
| `*.toml`, `.gitattributes`                                                                                                 | line-start: `#`                                           |
| `.npmrc`, `ansible.cfg`                                                                                                    | line-start: `#`, `;`                                      |
| `20auto-upgrades` (apt conf)                                                                                               | line-start: `//`                                          |

### Exemptions

Exemptions are exact paths, for content Kore does not author: patches
(`*.diff`) and vendored upstream files. A glob is not an exemption.

### The check

`mise run lint:comments [files…]` runs every rule on the given files, or on the
whole tree, and prints JSON: matches per language and per file, and the tracked
files no rule covers and no exemption names. It runs in three places:

- the post-edit hook, on the edited file;
- the commit hook, on staged files;
- CI `check`, on the whole tree. This is the gate a host's hooks path cannot
  switch off.

Fix a match by deleting the comment, moving a suppression into its tool's
config, or fixing the code. Do not add an exemption to pass the check.

### YAML collections

A YAML `{}` or `[]` that prettier formats to more than one line is written in
block style; one that fits on one line may stay. `mise run lint:yaml-flow
[files…]` reports each one that breaks the rule, on the commit hook's staged
files and on the whole tree in CI `check`. `--fix` rewrites them, except a
collection that holds a comment, a tag or an anchor.

Not checked: a document that is JSON from its root, the rendered fixtures of
`tools/kore`, a Helm template that does not parse as YAML, and the exact paths
in `ast-grep/yaml-flow-exemptions.json`, each with its reason.

### Identity check

A change whose parsed, rendered or compiled output is identical to its base needs
no live run before merge, cluster-facing or not.
`mise run identity-check <base> <head>` checks every file changed between the two
commits, per language. On a `no-behaviour-change` pull request the judge's
precheck runs the identity check itself, and a path it proves identical needs no
live run.

## Everything has a canonical name

This section gives the written forms of the principle
[Everything has a canonical name](docs/principles/platform/everything-has-a-canonical-name.md).
Name each ADR, plan, plan step, idea, issue and
pull request by its title, with a link.

- Write
  `[Code and config carry no comments](docs/decisions/0204-code-and-config-carry-no-comments.md)`,
  not `ADR 0204`.
- Write
  `[Spec: refer to things by name, not number](https://github.com/corekraft/kore/issues/3645)`,
  not `#3645`.
- A title link after a number does not make the number correct. Remove the
  number.
- An ADR name is its title without the `ADR nnnn:` prefix. A plan step name is
  the plan title and the step heading.
- In a heading, a front matter text field such as a summary or a flag-reason, a
  commit subject, or an issue or pull request title, write the name in words,
  with no link.
- In a code or config string, remove the reference unless the reader needs that
  document to act. A kept reference gives the title and the repository path.
- Numbers stay in data: lines that tools read, such as `Refs #n` and
  `Closes #n`, commit trailers, front matter lists of numbers such as
  `decided-by`, file names and URLs. They also stay in code, in quotes and in
  append-only records.

New text follows this rule now. Old text keeps its numbers until the
[Canonical References Plan](infra/plans/22-canonical-references.md) changes it.

## The commit hook's full unit run

The commit hook runs the full `tools/kore` unit suite with four workers. CI does the same. On main, that run took 171 s with two workers and 85 s with four. The budget is 120 s. A `KORE_TEST_WORKERS` value that is already set wins.
