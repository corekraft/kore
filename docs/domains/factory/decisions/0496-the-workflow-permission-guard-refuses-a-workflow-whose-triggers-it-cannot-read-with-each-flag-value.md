---
status: accepted
summary: The guard refuses a missing, null or unreadable `on:` value without a flag. The flag workflow-permissions-unreadable-on keeps only the stricter check of the written form.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0496: The workflow permission guard refuses a workflow whose triggers it cannot read, with each flag value

Source: [`docs/ideas/0205-signer-guard-refuses-unreadable-on.md`](../../../ideas/0205-signer-guard-refuses-unreadable-on.md)

Refines: [The signer guard refuses an on: value it cannot read whole, behind workflow-permissions-unreadable-on](../../../ideas/0205-signer-guard-refuses-unreadable-on.md). Its sentence 'behind workflow-permissions-unreadable-on' holds no longer for a value that the YAML parser cannot give.

## Context

- [The signer guard refuses an on: value it cannot read whole, behind workflow-permissions-unreadable-on](../../../ideas/0205-signer-guard-refuses-unreadable-on.md) put the refusal of an unreadable `on:` behind the flag `workflow-permissions-unreadable-on`. The flag is on in kore-local, its live run is confirmed, and the guard reads only the local value.
- The guard now reads the parsed YAML. When the parsed value of `on:` is missing, null or of a wrong type, the guard has no trigger list. Each later trigger check then has nothing to look at, so a pass would say nothing.

## Decision

1. No trigger list from the parser = refusal, with the flag on or off.
2. The flag gates only the check of the written form: an `on:` value that the parser reads, but that stands in a form the line check does not accept.
3. The flag goes to true by default or is removed by its own later change, not here.

## Consequences

- With the flag off, a workflow with such an `on:` passed before and is refused now. The 23 workflow files of the repository pass with both flag values.
- With the flag on, no verdict of these files changes.
- Way back: revert the change.
