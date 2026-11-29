---
status: accepted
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
- `docs/agents/domain.md` and the `write-adr` skill change with the move.
