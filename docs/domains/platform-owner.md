# The platform owner

The [context map](context-map.md) links to this file.

The `platform` owner holds the repository's root files. It has no lane, no
label, no capabilities and no glossary of its own. Its owned files are the
`owns:` list in this file's front matter, in the same form a charter uses, and
the ownership check (#2279) counts it as a charter. The list is a YAML flow
sequence, and Prettier ends it with a trailing comma, as it will every
charter's; the front-matter parser (#2278) reads it.

- **Why here and not a platform charter:** a `docs/domains/platform/` folder
  would look like a domain with no capabilities, glossary or decisions, and
  platform-wide ADRs stay in `docs/decisions/`, not in a domain folder. This
  file is already the one statement every agent reads, so the platform's list
  lives in its front matter.
- **What it owns:** AGENTS.md, CONTRIBUTING.md, the root README, glossary and changelog, root
  configuration, the npm lockfiles, `docs/index.md`, the vision, this map,
  `infra/plans/` and `docs/decisions/`, where platform-wide ADRs stay after
  each domain's ADRs move out. The release lock
  `infra/catalog/images.lock.json` is not a dependency lockfile; Images'
  charter places it.
- **How its files change:** only with the principles review, and
  [ADR 0120](factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)'s
  reserved list still routes to the owner.
- **Handing a file to a domain:** a charter that needs one of these files (for
  example `.sops.yaml` for Secrets) asks for it before its charter merges; once
  both have merged, moving it is a change of resource owner and goes to the
  owner as a brief.
