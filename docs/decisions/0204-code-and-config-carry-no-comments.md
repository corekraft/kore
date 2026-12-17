---
status: accepted
scope: platform
summary: Every code and config file carries no comments, only directives; a pinned ast-grep check enforces it, and a change whose output is identical to its base needs no live run.
date: 2026-12-01
last-verified: 2026-12-03
---

# ADR 0204: Code and config carry no comments

Source: [`infra/plans/20-no-code-comments.md` § Decisions](../../infra/plans/20-no-code-comments.md#decisions)

Refines: the "It just works" rule in [`AGENTS.md`](../principles/platform/README.md),
and [Integration specs may stub a domain's own cluster-facing modules](0104-integration-specs-may-stub-a-domain-s-own-cluster-facing-modules.md).

## Context

On 2026-12-01, 3,417 files held 19,924 comments. A comment is where a writer
records a justification the code cannot show: why a rule is suppressed, why a
value is odd, which ADR excuses it. That text is reviewed once, never checked
again, and drifts from the code beside it. The repository already has two
living homes for the why, in the domain's own terms: domain docs and ADRs.

The alternatives were a ratchet that bans only new comments, a baseline that
may only shrink, or keeping doc comments and suppressions. The owner chose a
full ban and one strip: knowledge that lives only in a comment has not earned a
place in domain docs.

## Decision

- Code and config carry no [comment](../domains/factory/GLOSSARY.md#code-text),
  doc comments and lint or type suppressions included. The only ignored text a
  file may hold is a [directive](../domains/factory/GLOSSARY.md#code-text): a
  shebang or a Dockerfile `# syntax=` line.
- A string a tool reads is data: a config field such as `reason`, a YAML block
  scalar, a template's rendered text. Markdown is out of scope.
- A suppression moves into its tool's config, or the code is fixed.
- The why goes in domain docs or an ADR, never in code, and code does not link
  to them; charters' `owns` globs map files to domains.
- A pinned ast-grep check finds comments, with a line-start rule for languages
  it has no grammar for. It runs on the edited file after each agent edit, on
  staged files at commit, and on the whole tree in CI `check`. Files Kore does
  not author (patches, vendored upstream files) are exempt by exact path.
- The existing comments go in one mechanical strip, which deletes them and
  moves nothing.
- A change whose parsed, rendered or compiled output is identical to its base,
  checked per language, needs no live run before merge, cluster-facing or not.
  The identity check is its proof, and the judge accepts it in place of a live
  run.
- [Integration specs may stub a domain's own cluster-facing modules](0104-integration-specs-may-stub-a-domain-s-own-cluster-facing-modules.md)'s rule that a spec declares its stubs in a header comment is
  dropped: the `vi.mock` call declares the stub.

## Consequences

- Names, types and tests carry intent. A reader who needs the why reads the
  domain's docs and ADRs, reached through the charter that owns the file.
- Knowledge that lived only in comments is lost on purpose, ADR citations
  included.
- The check bans comment syntax only. Prose in string fields, test names or log
  messages passes it; review covers those.
- Workflow action release tags, now trailing comments, move into a data file.
- The rule's text lives in `CONTRIBUTING.md`, with one pointer line in
  AGENTS.md.
