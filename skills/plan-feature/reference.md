# Reference

The rules `graph-check` enforces ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../docs/decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)), and the draft it reads.

## The chain

Every capability is a chain of shaped tickets: `shape:decision`, then `shape:contract`, then one or more `shape:impl` behind a flag (they run in parallel once the contract merges), then one `shape:live-proof` per flag and environment, then `shape:activation`, blocked directly by its live proof. `shape:dev-tooling` covers harness commands, skills, docs and tracker setup with no cluster change.

## Each ticket

- Exactly one `shape:` label, and a `**Shape:**` line in its body that names the same shape.
- A `## Files` section: one bullet per file or directory the ticket changes, the path in backticks. A decision or a live run changes no file, so it writes `- none`.
- For a product's ticket, exactly one `product-<name>` label. Cross-product rules skip an unlabelled ticket.

## Edges

- Give each blocked-by link no kind. The graph derives it: a link into a `shape:live-proof` or `shape:activation` ticket is needed-to-prove, any other is needed-to-build.
- A dependency only a proof needs hangs on the chain's live-proof ticket, never on an implementation.
- Include every blocker as a node in the draft, open or closed. A blocker missing from the list is refused.
- Two tickets that share a file need a blocked-by link between them. If the link exists only for that file, label the blocked ticket `edge:hot-file` and name the file in its `## Edges`. The label marks every blocked-by link into that ticket, so use it only when all of them are shared-file links. A link with another reason does not take the label.

## Products

- An implementation builds on its own product, or on another product's contract. A link from an implementation to another product's implementation, live proof or owner action is refused.
- A request between products goes through a `shape:contract` ticket, and carries a contract test the requester writes under `tools/<pkg>/integration/contracts/<requester>/` ([contract tests](../../docs/agents/contract-tests.md)).
- An `edge:hot-file` link across products is refused at any shape.

## Decisions

- A `shape:decision` body carries the decision brief ([Product scope and architecture reach the owner as researched, challenged briefs](../../docs/decisions/0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md)): the headings `### Question`, `### Declared category` (one of the four categories the form offers), `### Options`, `### Evidence links`, `### Recommendation`, `### Two-way-door tests` (four checkboxes), `### What was tried to make it reversible`, `### Unblocks` and `### Recommended default and its date, or none`. The check reads them with decide's parser and names each missing field.
- An owner action that other tickets wait on is a decision instead, with its brief, so its answer unblocks them.

## The draft

`{"nodes": [{"number": 9001, "state": "open", "labels": ["shape:decision"], "body": "...", "blockedBy": []}]}`. `labels`, `body` and `blockedBy` may be left out. `number` is a positive whole number, unique in the draft. `state` is `open` or `closed`.

## The worked example

[worked-example.json](worked-example.json) is a backup-restore chain: decision 9001, contract 9002, implementations 9003 and 9004 in parallel, live proof 9005 and activation 9006. It passes with exit 0 and a five-ticket critical path, and an integration spec runs it through the real command. Copy its shape, not its numbers.
