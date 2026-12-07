---
name: write-adr
description: Use when choosing between two designs, changing what a plan in infra/plans or a decision in docs/decisions says, or when a plan step refines an earlier decision.
---

# Write an ADR

Write one when a design choice, or a change to a plan or an earlier decision,
would otherwise be lost. Skip routine work the plan already says.

1. **Create it:** `node skills/bin/harness.mjs adr new --title <t> --summary <one sentence> --status <proposed|accepted> --source <plan path>#<heading-slug> [--refines "[<title>](<path>)"] [--domain <slug>] [--json]`.
   It picks the number, writes the skeleton, and adds the `docs/index.md`
   entry. `--domain` writes into `docs/domains/<slug>/decisions` once that
   domain's charter is on `origin/main`; until then it goes in `docs/decisions`
   and a `Note:` says why ([reference](reference.md)). In the same change, add
   its number to `docs/decisions/classification.yaml`, the domain slug or
   `platform` ([format](reference.md#classification-list)). Once a fallback's
   charter merges, set the slug and run `harness adr move <slug>`.
2. **Fill in** Context, Decision and Consequences. Say why the decision changed
   when it refines an earlier one. State the decision and its consequences, not
   the implementation. Keep it short.
3. **Replace an ADR:** `node skills/bin/harness.mjs adr supersede --old <N> --new <M> [--dry-run] [--json]`.
   It marks the old one `superseded` and links the replacement.
4. **Point, don't copy.** In the plan, replace prose that restates the decision
   with a one-line link to the ADR. Keep work items, exit criteria and headings.
   Name each ADR by its title and path, never by `ADR NNNN` alone
   ([rule](../../CONTRIBUTING.md#refer-to-things-by-name-not-number)).

Format details and refusals: [reference.md](reference.md).
