---
status: accepted
scope: platform
summary: The repository moves from a single context to one folder per domain under docs/domains, with its ADRs physically moved there, so agents read by progressive disclosure.
date: 2026-11-28
last-verified: 2026-12-01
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
  either place, then domains move in batches of up to five per pull request,
  each by script with every link rewritten, then the fallback is removed
  (refined 2026-11-30, see Refinements).
- Links in GitHub issues and comments cannot be rewritten;
  `docs/decisions/moved.md` maps each moved number to its new home.
- A term defined in two domains goes to the owner rather than being merged.
  (refined 2026-11-28, see Refinements)
- `docs/agents/domain.md` and the `write-adr` skill change with the move.

## Refinements (2026-11-28, domains grilling)

Settled while turning [Product Map and Domain Charters](../../infra/plans/18-product-lanes.md#step-4-product-map-and-domain-charters) and [Domain Documents Move](../../infra/plans/18-product-lanes.md#step-5-domain-documents-move), in the [Product Lanes Plan](../../infra/plans/18-product-lanes.md), into specs:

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
  This refines the [Knowledge Base Plan](../../infra/plans/4-knowledge.md)'s path-only upward links for ADRs.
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

## Refinements (2026-11-29, capability list fields)

Settled while building the domain documents' front matter (#2278). The
2026-11-28 spec left the `none` reason and the `environments` shape to the first
`CAPABILITIES.md` ticket, so they are fixed here:

- **`flag: none` takes `flag-reason`,** a text field spelled like the other
  kebab-case front matter keys (`last-verified`, `superseded-by`). It is required
  with `flag: none` and says why no flag guards the capability. It is refused
  beside a named flag, since it only explains a missing one.
- **`environments` is a flow map** from environment name to activation evidence,
  a non-empty string that names the evidence, such as an outcome or a
  `flag.activated` record: `environments: { local: "outcome 12" }`. Names follow
  the flag records' pattern, `^[a-z][a-z0-9-]*$`, so `local` and `kore-vps` both
  fit. An empty map, `{}`, is a capability no environment has activated yet.
- **Lists are flow lists.** `owns:`, `capabilities:`, and each capability's
  `products:`, `items:` and `environments:` are JSON-compatible flow values. A
  trailing comma is allowed, since Prettier writes one, so no Prettier override
  is needed.
- **A capability `id` is unique across domains.** A later file that repeats one
  is a finding on that file, and both records are kept for the overlap checks.

The checks and the status command that read these fields land with their own
tickets; this entry fixes the shape only.

## Refinements (2026-11-29, capability status command, #2281)

Settled while building `harness capability status` (#2281), from the advisor's
decisions on the issue and from the repository:

- **`decided-by` names the ADRs that decide a capability.** It is an optional
  flow list of ADR numbers, such as `decided-by: [193]`, read like `items`:
  whole positive numbers. The kb parser reads only the numbers, so a reader
  whose tree holds no ADRs, such as measure's ladder, keeps the capability.
  Whether each number names one ADR, in `docs/decisions` or in a domain's
  `decisions`, is kb-check's decided-by check, through the ADR lookup. The
  status command resolves each ADR and its status the same way, and refuses a
  number that names none. A capability is decided when any listed ADR is
  `accepted`, or when any of its items is a closed `shape:decision` issue.
- **No decided evidence, no status.** A capability whose decision is not
  evidenced is not written with a rung. Every mode refuses the run with exit 1
  and writes nothing, naming the capability. A capability enters a
  `CAPABILITIES.md` only once it is decided.
- **The ladder reads the highest rung whose evidence holds, through one rung
  function.** The rung function is `capabilityRung` in `flow/ladder-rungs.ts`
  (#2379). The status command and measure's ladder (#2156) both read it, so the
  file and the ladder never disagree (spec #2157, grilling Q7). `decided` is the
  gate the status command checks before it asks for a rung. The command shapes
  its evidence for that function in `capability/evidence.ts`: one closed
  `shape:decision` item is enough, and an accepted `decided-by` ADR counts as
  accepted as of now.
- **`built` for each kind of flag.** A `flag: none` capability is built when it
  has at least one `shape:impl` item and every such item is closed as completed
  by a merged pull request. A flag capability's `built` is the shared function's
  rule on its `shape:impl` items, so the declared-flag rule the advisor set
  (`infra/catalog/flags.yaml`) is not applied yet. The shared function cannot
  express it; the gap is listed for measure's lane in PR #2374. A flag
  capability's `proven` and `live` read its own flag's live run and activation.
- **`contract` follows the same rule as `built` for `flag: none`.** Its items
  labelled `shape:contract`, at least one, all closed as completed by a merged
  pull request. This is the status command's rule, not one the advisor decided.
- **`proven` and `live` read vps only.** The environment named `vps` is the
  overlay of the kubectl context `kore-vps` (`infra/environments/vps`).
  `proven` is a confirmed live run in `vps` that `findProof` returns as
  `live-run`, and never an owner waiver. `live` is a `flag.activated` record
  labelled `<flag>@vps`. Local evidence never counts above `built` ([Local proof clears a flag for every non-local environment](../domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)).
- **The command** is `harness capability status`. Read-only by default;
  `--write` rewrites only each differing status token; `--check` exits 1 on any
  difference; `--json` prints the report as one object. Any problem in a
  `CAPABILITIES.md`, a `decided-by` number that names no single ADR, or a
  capability with no decided evidence, refuses every mode with nothing written.

## Refinements (2026-11-29, the ADR path to decided, #2414)

Settled while the ladder was built from the status command's decided-by link.
This refines the rule for `decided` in #2281 and adds no field, since
`decided-by` already names the ADRs that decide a capability; [Each domain keeps its own charter, capabilities, glossary and ADRs](0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md) is not
superseded.

- **The ladder reads the path to decided.** A capability's `decided` rung holds
  from the calendar day in its `decided-by` ADR's `date:` front matter, the day
  the ADR is taken as accepted. Before that day the ADR counts for nothing. An
  ADR proposed earlier and accepted later keeps its `date:` unless it is
  updated when accepted, so the ladder then dates `decided` from the earlier
  day. The write-adr reference gives no rule for that case, and the ladder does
  not print this gap.
- **Only the ADRs a capability lists count.** An ADR that another capability
  lists, or that no capability lists, never decides this one. A listed number
  that names no single ADR counts nothing, and the ladder keeps the capability:
  as with a tree that holds no ADRs, kb-check's decided-by check reports the
  number, not the reader. A listed ADR that is not `accepted`, or whose `date:`
  names no calendar day, counts nothing.
- **Older capability files keep their rungs.** `decided-by` is optional, so a
  capability without it reaches `decided` only through its closed decision
  items, as before. A ladder read with no ADR dates reads no ADR as accepted.
- **The status command still reads an accepted `decided-by` ADR as accepted as
  of its run.** It writes a rung for today, so it and the ladder agree for any
  accepted ADR whose calendar-day date has passed.

## Refinements (2026-11-29, the move command, #2315)

Settled while building the script that moves one domain's ADRs:

- **The script is `harness adr move <slug>`,** a harness command rather than a
  file under `tools/harness/scripts`, since the adr code domain it reads
  (classification list, ADR lookup) runs only in the built bundle.
  `--dry-run` reports and changes nothing. `--main` names the ref the
  domain's charter must be on, `origin/main` by default.
- **A link counts as one to a moved ADR when it resolves there** from its own
  file's folder, inline or by reference. Every relative link inside a moved ADR
  is rebased from its old folder. A link label that shows the old path in code,
  as each `docs/index.md` entry does, shows the new one, and a `superseded-by`
  front matter path follows the move, so kb-check stays clean.
- **Only a numbered file in a decisions folder is an ADR.** The generated
  `docs/decisions/moved.md` sits beside the root ADRs but carries no ADR front
  matter, and kb-check does not read it as one. It is a list, regenerated in
  full on each move, of every ADR in a domain folder and its path.
- **The move stages what it changes:** `git mv` for each ADR, then `git add`
  for each rewritten file, so moved.md is tracked when kb-check runs. A failed
  run is discarded and rerun from fresh main, as a conflicting move is.

## Refinements (2026-11-30, batched moves, #2423 to #2427)

Recorded from the owner's decision of 2026-11-30:

- **Moves run in batches of up to five domains per pull request,** in chain
  order, the tracer first and the largest last. Each domain in a batch moves by
  `harness adr move <slug>`, the idempotent script, from fresh origin/main.
- **Why:** each move rewrites `docs/index.md`, `docs/decisions/moved.md` and the
  root `GLOSSARY.md`. One pull request per domain would conflict on those three
  files at every step; a batch touches them once. Each domain still runs the
  same script, so a domain's result is the same whether it moves alone or in a
  batch.
- The first batch is database-change, mesh-security, cli and platform-releases,
  one pull request for #2423, #2424, #2426 and #2427.

## Refinements (2026-12-01, the capability check, #2282)

Recorded from the owner's decision on #2282, approved 2026-12-01. kb-check
compares each `CAPABILITIES.md` status with what `harness capability status`
computes, read-only, and the check is an error from the start. Two rules sit
under it, and neither supersedes this ADR:

- **D1, CI reads the evidence with the workflow's own token.** The
  `static-checks` job gets `contents: read`, `issues: read` and
  `pull-requests: read`, and keeps `persist-credentials: false`.
  `GH_TOKEN: ${{ github.token }}` is set on the Knowledge base step only, never
  on the job. That token is the default one, short-lived, scoped to this
  repository and read-only; no secret, PAT or key is created or widened. A
  failed `gh` call is one line that names the call and says to set `GH_TOKEN`
  or run `gh auth login`; kb-check never skips the check silently.
- **D2, with no ledger file the check reads no activations.** Where the ledger
  file is missing (CI), statuses are computed with no activations. A row marked
  `live` that names a flag is a warning, which never fails `--strict`. Every
  other differing row is a finding, and a `flag: none` capability marked `live`
  is a finding. On lane hosts, where the ledger file exists, the comparison is
  full.

## Refinements (2026-12-16, the activation records in git)

Recorded for [Keep flag activation records in git, so each machine computes the same capability status](https://github.com/corekraft/kore/issues/5834). This
replaces two rules above: that `live` reads the `flag.activated` ledger, and
rule D2, which read no activations where the ledger file is missing.

- **`live` reads git, not the ledger.** A `flag.activated` record in the local
  ledger no longer makes a capability `live`. The activation is a record in
  `infra/activations.yaml`, one per flag and environment, with the time and the
  idea that holds the proof (or `measurement`). The activate command adds the
  record in the same run that turns the flag on, and adds none when one exists.
  The status command and kb-check read that file from the checkout, so every
  machine and CI compute the same status for one commit. Reason: a record in the
  ledger, a file outside git, gave each machine its own status.
- **No ledger case.** The check takes no ledger input. With a ledger present,
  absent or empty, the findings are the same. D2 is withdrawn. A row marked
  `live` with no activation record in git is a finding on each machine and in
  CI. No warning path exists for it.
- **Statuses change only through the write command.** A status token is rewritten
  by the status command with `--write`, never by hand.
