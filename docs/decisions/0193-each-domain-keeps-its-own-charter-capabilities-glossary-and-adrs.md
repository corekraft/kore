---
status: proposed
summary: The repository moves from a single context to one folder per domain under docs/domains, with its ADRs physically moved there, so agents read by progressive disclosure.
date: 2026-11-28
last-verified: 2026-11-28
---

# ADR 0193: Each domain keeps its own charter, capabilities, glossary and ADRs

Source: [`infra/plans/18-product-lanes.md` § Step 5](../../infra/plans/18-product-lanes.md#step-5-domain-documents-move)

## Context

`docs/agents/domain.md` declares a single context: one 714-line glossary and
178 ADRs in one folder. Every agent reads all of it or guesses which parts
matter, so a domain agent cannot be an expert in its domain. The owner chose
progressive disclosure over tagging ADRs in place.

## Decision

- **Each domain has a folder,** `docs/domains/<domain>/`, holding
  `CHARTER.md` (what it offers and refuses, invariants, owned code),
  `CAPABILITIES.md` (each capability with status, flag, the products it
  supports and its items), `GLOSSARY.md` and `decisions/`.
- **ADRs move physically** into their domain's `decisions/`. Platform-wide
  ADRs stay in `docs/decisions/`. Numbers stay global.
- **A context map at the root** lists the domains, the cross-domain products,
  their dependencies, and terms that mean different things in different
  domains. Cross-domain products have no glossary of their own.
- **Agents read in order:** AGENTS.md, the context map, the domain's charter,
  then its glossary and only the ADRs the task touches.

## Consequences

- The move is expand, move, contract: tools first find an ADR by number in
  either place, then domains move one at a time by script with every link
  rewritten, then the fallback is removed.
- Links in GitHub issues and comments cannot be rewritten;
  `docs/decisions/moved.md` maps each moved number to its new home.
- A term defined in two domains goes to the owner rather than being merged.
  (refined 2026-11-28, see Refinements)
- `docs/agents/domain.md` and the `write-adr` skill change with the move.

## Refinements (2026-11-28, domains grilling)

Settled while turning Steps 4 and 5 of plan 18 into specs:

- **Dormant domains.** Areas with accepted ADRs but no open work (telemetry,
  identity, policy and others) are domains too, with a charter and no lane
  until work arrives, so every ADR has a home.
- **The folder is the domain.** ADRs carry no per-file domain field. One
  classification list, number to domain, drives the move and becomes
  `docs/decisions/moved.md`. Only an ADR that stays at the root carries
  `scope: platform`; the contract check refuses a root ADR without it.
- **Code points at ADRs by number.** Code headers change once, during expand,
  from `// Docs: docs/decisions/NNNN-….md` to `// ADR: NNNN`, resolved by
  number in either folder, so a move never rewrites code another domain owns.
  This refines plan 4's path-only upward links for ADRs.
- **Owned code is declared** as `owns:` globs in each charter's front matter.
  Two charters claiming one file is an error; unowned files and a pull request
  outside its product's paths are audit findings first.
- **A term two domains share** is defined once in the context map when it means
  one thing, and listed as a pair when it means two. Only a recommended merge
  of two definitions goes to the owner, batched per move. This refines the
  Consequences line above, which sent every term defined in two domains to the
  owner. A term both domains use with the same meaning merges nothing: the root
  glossary already has one definition per term, so defining it once in the
  context map asks no decision. A term with two meanings cannot be merged, so
  it stays a pair. The owner still decides every merge: a recommended merge goes
  to the owner, batched per move, and without an answer the two definitions stay
  apart.
