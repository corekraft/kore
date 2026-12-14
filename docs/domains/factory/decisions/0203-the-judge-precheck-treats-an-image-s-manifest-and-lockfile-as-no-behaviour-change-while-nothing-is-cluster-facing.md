---
status: accepted
summary: An image's package.json, package-lock.json and its src test files match no-behaviour-change while the diff touches no cluster-facing file; this refines "The judge precheck treats developer tooling as no behaviour change" and names the quiet set and its limits.
date: 2026-12-02
last-verified: 2026-12-02
---

# ADR 0203: The judge precheck treats an image's manifest and lockfile as no behaviour change while nothing is cluster-facing

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md); the decision advisor's ruling on [issue #2938](https://github.com/corekraft/kore/issues/2938) set its limits.

## Context

[The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md) lists the developer tooling the precheck leaves out of the behavioural
paths. An image under `images/<name>` is not tooling: its Dockerfile and source
run in a cluster. Its package manifest and lockfile, though, change only
dependency records, and a diff that changes nothing else cannot be cluster-facing.
The precheck read those two files as behavioural, so a change to them could not
truthfully declare `no-behaviour-change`.

This decision names exactly those paths, and only while the diff touches nothing
that runs in a cluster. A digest bump still changes a cluster-facing file, so it
still needs its live run.

## Decision

For `no-behaviour-change` only, the precheck leaves a changed path out of the
behavioural paths when it is exactly one of these, with `<name>` a single path
segment that starts with a letter or digit and holds only letters, digits, `.`,
`_` and `-`:

- `images/<name>/package.json`
- `images/<name>/package-lock.json`
- `images/<name>/src/*.test.js`. [The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md) already counts a `.test.js` file as
  quiet wherever it sits, so this line names the set without adding to it.

The limits are these.

1. **Only while the diff is not cluster-facing.** The exemption applies only
   while `clusterFacing(files)` is false for the whole diff. Any file under
   `apps/`, `infra/` or `catalog/`, or on a chart path, on either side of a
   rename, makes every image path behavioural again. The cluster pattern is the
   same expression as before; it moved from `verdict.ts` to `hints.ts` beside the
   exemption, because `hints.ts` cannot import `verdict.ts` without a cycle, and
   `verdict.ts` re-exports it. No entry was added to it.
2. **Everything else under `images/` stays behavioural.** That covers the
   Dockerfile, the non-test source, the entrypoint and config, any nested path,
   and any name with a leading dot or a dot segment.
3. **A renamed file is quiet only when both paths are.** A rename from a product
   path, or into a non-quiet image path, is behavioural.
4. **A mixed diff stays behavioural.** The diff is behavioural when any of its
   paths is, and the behavioural paths are still named.
5. **Fail closed.** A path the precheck cannot place is behavioural.
6. **No other pattern moves.** `expand-contract`, `feature-flagged`,
   `dark-launched` and `branch-by-abstraction` are unchanged, as is the tooling
   rule for `tools/kore/package.json` and the lockfile in [The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md).
7. **The path alone decides.** Unlike the tooling manifest rule of [The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md), this
   exemption reads no content, so a dependency added to an image's manifest is
   quiet by path. The judge reads the diff; the precheck's answer is a hint.
8. **No merge permission and no live-run waiver.** This decision grants no merge.
   A cluster-facing change to an image needs its live run before merge, as
   AGENTS.md requires.

## Consequences

- A dependency refresh confined to an image's manifest, lockfile and tests
  matches `no-behaviour-change` with the pattern it truthfully declares.
- Any change that reaches a cluster-facing path, including a digest bump in an
  overlay or a chart, keeps the live run and the behavioural reading.
- The judge's check of the diff is the backstop for a manifest change that the
  path rule cannot see through.
