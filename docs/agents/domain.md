# Domain Docs

How the engineering skills should consume this repo's domain documentation when
exploring the codebase. The layout is multi-context: each domain keeps its own
charter, capabilities, glossary and decisions
([Each domain keeps its own charter, capabilities, glossary and ADRs](../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).
The root holds the context map, the platform-wide decisions and the term index.

## Before exploring, read these, in this order

1. **`AGENTS.md`** at the repo root: the principles every change follows.
2. **[`docs/domains/context-map.md`](../domains/context-map.md)**: every domain
   and cross-domain product with its slug, its open items, its dependencies,
   the shared terms and the homonym pairs (terms that mean different things in
   different domains).
3. **The domain's charter**, `docs/domains/<slug>/CHARTER.md`: what the domain
   offers and refuses, its invariants and the code it owns.
4. **The domain's glossary**, `docs/domains/<slug>/GLOSSARY.md`, then **only the
   ADRs the task touches**. Look in the domain's own
   `docs/domains/<slug>/decisions/` and in the platform-wide
   `docs/decisions/`. Grep those folders for the area, and use `docs/index.md`
   to find an ADR by its subject.

When the task is a plan step, also read the active plan in `infra/plans/`: it
records why each step exists.

The root `GLOSSARY.md` is the term index. Read it when a term is not in your
domain's glossary. Each entry names its home: a shared term or homonym pair
belongs to the context map, and a domain term to that domain's glossary. Until
the glossary split lands, some shared definitions still sit in the root, which
is the index. **Domain** and **Code domain** stay shared, each with its _Avoid_
line.

Cross-domain products have a row in the context map but no folder, glossary or
charter of their own.

If a domain's glossary or decisions folder doesn't exist yet, **proceed
silently**. Don't flag its absence; don't suggest creating it upfront. The
`/domain-modeling` skill (reached via `/grill-with-docs` and
`/improve-codebase-architecture`) creates a glossary lazily when terms actually
get resolved.

## File structure

```
/
├── AGENTS.md                      the rules every change follows
├── GLOSSARY.md                    term index: shared terms and homonym pairs
├── docs/
│   ├── index.md                   one line per document, every ADR included
│   ├── decisions/                 platform-wide ADRs, numbers global
│   │   ├── classification.yaml    each ADR number mapped to its home
│   │   └── moved.md               old ADR links to their domain path (generated)
│   └── domains/
│       ├── context-map.md         domains, cross-domain products, shared terms
│       └── <slug>/                one folder per domain (e.g. cli, images, policy)
│           ├── CHARTER.md         what the domain offers and refuses
│           ├── CAPABILITIES.md    each capability, its status, flag and items
│           ├── GLOSSARY.md        the domain's own terms
│           └── decisions/        ADRs the domain owns, numbers still global
├── infra/plans/                   plans, plan 18 among them
└── tools/kore/src/                code; each code domain sits inside one domain
```

A slug names the `product-<slug>` label, the `docs/domains/<slug>/` folder and
the charter in it. The `docs/decisions/` folder keeps only ADRs whose home is
`platform`; an ADR that moved has its old path in `moved.md`.

## Recording decisions

ADRs live in `docs/decisions/` or in a domain's `decisions/` folder, never
`docs/adr/`. Create a new one through the repo's `write-adr` skill. It owns the
format and numbering, and adds the ADR to `docs/index.md`. Don't use the
plugin's ADR format.

Where a new ADR goes depends on its home. A platform-wide ADR, one that sets a
rule for the whole repository or factory, or binds three or more domains, stays
in `docs/decisions/`. Any other ADR goes to the domain that owns the resource it
decides. Its home is recorded in `docs/decisions/classification.yaml`.

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor
proposal, a hypothesis, a test name), use the term as its home defines it: the
domain's `GLOSSARY.md` for a domain term, the root term index for a shared term,
and the context map for a homonym pair. A homonym means different things in
different domains, so read it in the sense of the domain you are in and don't
merge the meanings. Don't drift to synonyms a glossary entry explicitly avoids.

If the concept you need isn't defined yet, that's a signal: either you're
inventing language the project doesn't use (reconsider) or there's a real gap
(note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than
silently overriding:

> _Contradicts ADR-0007 (identity workload authorization), but worth reopening because…_
