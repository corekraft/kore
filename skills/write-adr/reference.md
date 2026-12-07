# write-adr reference

Read when a `harness adr` call refuses or the file needs a hand edit.

## Frontmatter

Flat, JSON-compatible YAML, scalar strings only:

```yaml
---
status: accepted
scope: platform
summary: One sentence saying what this ADR decides.
date: 2026-11-07
last-verified: 2026-11-07
---
```

`status` is `proposed`, `accepted` or `superseded`. A superseded ADR also has
`superseded-by:` with the replacing ADR's path from the repository root. A root
ADR in `docs/decisions` needs `scope: platform`; a domain's ADR needs no `scope`
line. There are no `Status` or `Date` bullets.

## Body

Title `# ADR NNNN: <decision>`, a `Source:` line linking the plan section (with
its `#anchor`), an optional `Refines:` line, then Context, Decision,
Consequences.
[Implement `kore` as a Node.js TypeScript executable](../../docs/domains/cli/decisions/0001-kore-typescript-cli.md)
is the model.

## Classification list

`docs/decisions/classification.yaml` maps every ADR number to its home: a
domain slug from [`docs/domains/context-map.md`](../../docs/domains/context-map.md)
(one of the 16 domains or a dormant domain) or `platform`, for an ADR that
stays in `docs/decisions/`. The domains move script reads it, and it becomes
`docs/decisions/moved.md`
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).
Its parser, `parseClassification` in `tools/harness/src/adr/classification.ts`,
holds the contract:

```yaml
{
  "0193":
    {
      "home": "platform",
      "why": "The domain layout itself: charters, glossaries and ADR folders for every domain.",
    },
}
```

- One flow map, no comments; Prettier's trailing commas are fine.
- Keys are four-digit ADR numbers in strictly ascending order, each once.
- Each value has exactly `home` and `why`; `why` is one line saying why the
  ADR belongs there.
- An ADR's file sits in the folder its home gives: `docs/decisions` for
  `platform`, `docs/domains/<slug>/decisions` for a domain. `adr show` refuses
  a file in any other folder and names the fix; `adr move <slug>` moves the
  root ones of a domain whose charter is on `origin/main`.
- Platform-wide means the ADR sets a rule for how the whole repository or
  factory works, or binds three or more domains. Otherwise its home is the
  domain that owns the resource it decides, and other domains link to it. A
  superseded ADR keeps its domain's home.

## What the tools check

- `adr new` numbers from the highest ADR in `docs/decisions` and in every
  `docs/domains/<slug>/decisions`, requires an existing `--source` plan and
  heading slug, rejects `--status superseded`, and writes nothing on refusal.
- `adr new --domain <slug>` refuses a slug that is not a domain slug, and asks
  git whether `docs/domains/<slug>/CHARTER.md` is on `origin/main`
  (`git cat-file`). Only then is the ADR written into the domain's folder, with
  its Source link and index entry relative to that folder. Otherwise it is
  written into `docs/decisions` and the output starts with a `Note:` line that
  says why and what to do next. The index entry of a domain ADR points to its
  domain path, `domains/<slug>/decisions/NNNN-<slug>.md`.
- `kb-check` requires `scope: platform` on every root ADR in `docs/decisions`
  and fails one that lacks it; a domain's ADR needs none.
- `adr supersede` refuses a missing old or replacement ADR, an old ADR that is
  already superseded (naming the ADR that replaced it and the command to chain from it), a superseded replacement, an ADR superseding itself, and a number shared by two files (renumber one).
  It changes only the old ADR's `status:` line and adds its `superseded-by:`
  line; `--json` lists exactly those lines. The index is untouched.
