---
status: accepted
scope: platform
summary: Every spec, plan and brief a person or an agent issues, on any host, goes through harness ste check against the ASD-STE100 Simplified Technical English rules first; decision post brief runs the same check as an audit.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0225: Specs, plans and briefs are checked against ASD-STE100

Source: [`infra/plans/11-agent-delivery-loop.md` § Principles](../../infra/plans/11-agent-delivery-loop.md#principles)

## Status

The owner gave this rule directly on 2026-12-06 and asked for it to merge at
once.

## Context

Specs, plans and briefs pass work from one session to the next. A reader on a
different model, or a person, must read each one the same way. Long sentences,
the passive voice and vague words make two readers find two meanings.
ASD-STE100 (Simplified Technical English) is a controlled language for
technical text. It limits sentence length and paragraph length, it asks for the
active voice, and it gives a dictionary of approved words.

## Decision

1. **Every spec, plan and brief goes through the check before you issue it.**
   This includes a `/to-spec` spec, a plan in `infra/plans`, a plan-feature
   chain, a decision brief and a session brief. Run
   `harness ste check <file>`, or pipe the text on stdin. Fix each finding and
   run the check again until it passes.
2. **The rule applies on every host.** It applies on the owner's machine and on
   an agent host (kore-agents). The check is part of the harness bundle.
   It is read-only, so a read-only role such as the griller can run it.
3. **The check measures what a tool can measure.** A numbered step has at most
   20 words, and another sentence has at most 25 words. A paragraph has at
   most 6 sentences, and the voice is active. For each common unapproved word, the
   check names the approved word. It skips front matter, headings, tables and
   code. It does not hold the full ASD-STE100 dictionary, so the writer
   applies the remaining rules.
4. **`decision post brief` runs the check as an audit.** It writes each finding
   to stderr and still files the brief, under audit before enforce. A later
   decision can make it refuse a brief that does not pass.

## Consequences

- Each role definition that writes a spec, a plan or a brief names the check.
- Quoted text, code and ADR history stay as they are. The rule covers the prose
  that you issue.
- The tool can flag a correct sentence, for example a state that looks like a
  passive. The writer then rewrites it or accepts the finding in the report.
