---
status: accepted
summary: A diff that adds no overlay flag matches feature-flagged when its non-test source reads a flag that every base overlay declares false wherever it is declared; the overlay-line rule it extends is existing precheck behaviour, the patterns are "Live proof gates activation, not merge"'s, and this names the fail-closed cases and what the match does not prove.
date: 2026-12-02
last-verified: 2026-12-03
---

# ADR 0209: The judge precheck matches feature-flagged to code that reads a declared off flag

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: the `feature-flagged` reading of the precheck. The patterns are declared by [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md); the overlay-line rule this extends is existing precheck behaviour with no ADR of its own, and [The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md) decides only no-behaviour-change. The flag it names is declared by [The controller reaches a managed registry through a forward over the tailnet](../../images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md).

## Context

The precheck builds the `feature-flagged` hint only from flags that a diff adds to
an environment overlay. A change that gates new code behind a flag already
declared and off everywhere adds no overlay line, so no safety pattern matched it:
`feature-flagged` read the diff as adding no flag, and `dark-launched` needs a flag
on in local. The flag `registry-tailnet-forward` is the case: declared false in the
managed and vps overlays, absent from local, read by the code of [The controller reaches a managed registry through a forward over the tailnet](../../images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md). A PR
that builds dark behind it could not truthfully declare any pattern.

## Decision

For `feature-flagged` only, when the diff adds no overlay flag line, the precheck
matches when all of the following hold.

1. **No overlay is edited.** No changed path, on either side of a rename, is an
   environment overlay `infra/environments/<name>/environment.yaml`.
2. **Every overlay at the base is read.** The overlays are read at the merge base,
   the same base the manifest is read at, whether or not the diff touches them. The
   environment directories are listed through the contents API, not the recursive
   tree, so a large base tree cannot truncate the list. An
   overlay that is not JSON-compatible YAML, or whose features are not an object, is
   unreadable and fails the match. An overlay with no features object declares no flag.
3. **The source names a declared flag.** An added line of non-test source, that is
   a file that is not Markdown, not under `docs/`, not a spec or test, and not test
   support (`*.fixtures.ts`, `*-fixtures.ts`, `*-support.ts`, `*.live.ts`, or any
   path with a `testing/` directory segment, such as `src/testing/`), contains
   the flag's name as a quoted literal: `"name"`, `'name'` or `` `name` ``. A name
   inside another identifier does not count.
4. **Each read flag is off wherever it is declared.** At least one declared flag is
   read, and every overlay that declares each read flag gives it `false`. An overlay
   that does not declare it does not count against it, so a flag absent from local
   and false in vps and managed matches.

The hint names the flags it read, as `existingFlags`. The precheck still lists
`gating not verified` for the judge.

Fail closed: a name that no overlay declares, a flag that is true in any overlay or
holds a value other than `false`, a diff that edits an overlay, an overlay that
cannot be read, a diff that reads no declared flag, and a name quoted only in test
support each stay a mismatch. When the
diff adds an overlay flag line, the existing overlay-line rule decides alone, as before.
`dark-launched` keeps its meaning: a flag on only in local, and it is not widened.

## Limits

- **Reading a name is not proof of gating.** The match shows that the source names
  a flag declared off. It does not show that the new code is behind a branch on
  it; the judge reads the diff, and a live run proves nothing about gating.
- **Only quoted names count.** A flag read through a constant that holds the name
  is found where the constant's own line names the flag, and a bare identifier is
  not read as a flag.
- **A diff that reads a misspelled flag and a declared off one still matches.** The
  precheck cannot tell a misspelled flag from another string literal, so it reports
  the declared flags only; the judge reads the rest.
- **No merge permission and no flag turned on.** The match grants no merge. Only
  `harness flag activate` turns a platform flag on, after a recorded live-run
  outcome ([Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)) or the other proofs AGENTS.md names. The one exception is a
  platform-owned app flag, which the platform turns on under [App delivery answers revise the bump judge, app flag activation and the copy transport](../../../decisions/0211-app-delivery-answers-revise-the-bump-judge-app-flag-activation-and-the-copy-transport.md).

## Consequences

- A change that builds dark behind a flag already declared and off in every overlay
  it appears in declares `feature-flagged` and passes the precheck's pattern check.
  The first such case is PR #3100, parked on #2502.
- A change that turns a flag on, or edits an overlay to do it, keeps its existing
  reading under the existing overlay-line rule and is refused by this rule.
- The overlays are listed from the base on every `feature-flagged` precheck,
  which adds one directory listing per environment and one read per overlay to
  that precheck.

## Refinement, 2026-12-10: an overlay edit that only adds gated layers

Behind the `judge-overlay-layers` harness flag, which is off in local, rule 1 relaxes for one edit. The relaxation is needed because a change that adds a flag-gated `componentValues` layer must edit an overlay, as [the pull request that reloads Prometheus for the disk rules](https://github.com/corekraft/kore/pull/4458) does. An overlay edit passes when it only adds `componentValues` layers, and each added layer is gated by a `valuesFlags` entry of the component catalog that is off in every overlay and that the diff reads. The catalog and the overlays are read at the merge base. An edit that changes any other value, or that pairs with a catalog edit in the same diff, stays a mismatch, and its reason is named in the mismatch text. With the flag off, the match is the one this record describes.

A layer stays a mismatch unless its component declares `layersFilteredByValuesFlags` in the [component catalog](../../../../infra/catalog/components.yaml). That declaration is the data source for this rule, and the judge reads it at the merge base. A component with no declaration is refused by default, so a component added later cannot pass a layer by being left off a list. A component gets the declaration only when kore reads its cluster-facing layers through the `valuesFlags` filter, and the declaration merges to main before any layer that relies on it. Some validation and preflight checks also read a layer of any component without the flag. The match does not refuse a layer for those checks, because they change nothing in a cluster.

## Refinement, 2026-12-23: a flag that an app declares

The match also reads `apps/<app>/flags.yaml` as a place that declares a flag. Before this refinement, the match refused a change behind an app flag that was off, because no overlay declares such a flag. The ticket is [fix(harness): the pattern check reads the app flag files, and --base main does not turn it off](https://github.com/corekraft/kore/issues/8688). The rules above stay in force, with these additions.

- The match reads each app flag file at the merge base. It also reads each app flag file that the diff changes at the head.
- A file declares a flag when the flag is in the file at the head. So a change can declare a flag and name it in one diff. A change that removes the declaration does not match.
- The flag is off when `default` is `false` at the merge base and at the head, and no environment flag file turns it on.
- A line in an app flag file does not name a flag.
- A line in a test of an app does not name a flag of an app. A test of an app is a file under a `src/test/` directory, or a Python file whose name starts with `test_`.
- An app flag file that is not a JSON object with a flags list stops the check. The message names the file, the commit and the fix.

App code often names its flag through its own constant. A change that uses only the constant stays a mismatch.
