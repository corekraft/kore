---
name: plan-feature
description: Use when a feature needs its chain of issues built and filed: decision, contract, implementations, live proof, activation. Checks the whole graph before any issue is written.
---

# Plan a feature

Build a feature's whole chain as a draft, check it, and file only what passes. The shapes, edges and brief fields are in [reference.md](reference.md); [worked-example.json](worked-example.json) is a chain that passes.

1. **Read first.** `gh issue view <n> --json number,title,body,labels,comments` for the parent and every issue the chain touches, open or closed. Reads change nothing.
2. **Draft the chain** as `.kore/plan-feature/<parent>.json`: `{"nodes": [...]}`, one node per ticket with `number`, `state`, `labels`, `body` and `blockedBy`. Existing tickets keep their numbers; each new one takes a placeholder above every existing issue number.
3. **Check each body against ASD-STE100:** each ticket body is a brief, so write it to a file and run `node skills/bin/harness.mjs ste check <file>`. Fix each finding until it passes ([Specs, plans and briefs are checked against ASD-STE100](../../docs/decisions/0225-specs-plans-and-briefs-are-checked-against-asd-ste100.md)).
4. **Check the draft:** run `plan graph-check --from <draft>` on the draft file (its other flags: `node skills/bin/harness.mjs plan graph-check --help`). Exit 1 names each cycle or finding with its fix; fix it in the draft and check again.
5. **Only after exit 0**, file or edit: `gh issue create` for each new ticket with its labels, `gh issue edit` for each existing one, and each blocked-by link ([issue tracker](../../docs/agents/issue-tracker.md)). Swap each placeholder for the real number.
6. **Check what was filed:** `node skills/bin/harness.mjs plan graph-check <parent>`. It reads GitHub and changes nothing; fix any drift it names.

Never create or edit a ticket that a check has not passed.
