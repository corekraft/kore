---
status: proposed
scope: platform
summary: Refines the consequences of "The owner keeps only money" and "Product scope and architecture reach the owner as researched, challenged briefs". Behind decision-no-default-advisor, a decision brief that names no default goes to the advisor, not to an owner wait, unless the owner keeps it by the hard-limit or reserved matcher. A one-way door still never defaults on silence.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0226: A no-default brief the owner does not keep goes to the advisor

Refines: [The owner keeps only money](0222-the-owner-keeps-only-money.md), in its consequence that a brief naming no default still waits as one-way. It also refines [Product scope and architecture reach the owner as researched, challenged briefs](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md), in its rule that a one-way door never defaults.

## Status

Proposed on issue #3268 under [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule 4. The loop changes its own routing. So the change is a harness idea with a primary metric and a window ([idea 0133](../ideas/0133-no-default-brief-to-advisor.md)).

A Sonnet challenger on a different model than its author runs before the change merges. The record becomes accepted when that challenger passes and the change merges.

The flag that the change adds stays off in every overlay. The loop turns it on in `local` only after a recorded outcome ([The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule 7).

## Context

[The owner keeps only money](0222-the-owner-keeps-only-money.md) keeps money and the owner's stop with the owner. It sends every other question to the advisor or to a challenged brief. Its consequences name one gap. A brief that names no default still waits as a one-way door. On 2026-12-05 that gap held 35 decisions in the owner's inbox.

A brief with no default cannot take one on silence. So it waits for the owner to answer, even when nothing in it touches money, the charter or a reserved category.

[Product scope and architecture reach the owner as researched, challenged briefs](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md) and [The owner keeps only money](0222-the-owner-keeps-only-money.md) both say that a one-way door never defaults on silence. That rule stays. The problem is the place where such a brief waits. It waits for the owner, when the factory's advisor could decide it.

## Decision

1. **A no-default brief that the owner does not keep goes to the advisor.** With `decision-no-default-advisor` on in `local`, the schedule routes a brief with no default to `advisor`. The inbox does not list it. The lead spawns the advisor for it.
2. **The owner keeps a no-default brief when one of these holds:**
   - the charter matcher names a hard limit (money, the charter files, `hold all`) or a secret path (`matchedBy(text, true)`);
   - the reserved matcher names a reserved category other than `product-scope` and `architecture`, which [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) gives a default (`reservedCategory(text)`);
   - the brief declares the `other-reserved` category.

   The matched text is the question, the recommendation and the options. The inbox lists a kept brief as one-way, so it counts in the scorecard.

3. **A one-way door never defaults on silence.** A no-default brief has no default to take. So the flag never acts on it. It posts nothing, records nothing, labels nothing and closes nothing. Its action is `advisor`. When the owner keeps it, the existing one-way route applies.
4. **The flag is off in every overlay.** The catalog entry applies to `local` only. The loop turns the flag on in `local` after a confirmed outcome ([The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule 7). With the flag off, every route stays as [The owner keeps only money](0222-the-owner-keeps-only-money.md) and [Product scope and architecture reach the owner as researched, challenged briefs](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md) state it.
5. **The charter is not edited.** [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), [The owner keeps only money](0222-the-owner-keeps-only-money.md), `decision/reserved.ts`, `decision/hard-limits.ts` and the charter gate stay as they are. [The owner keeps only money](0222-the-owner-keeps-only-money.md) keeps its text. This ADR is the dated refinement of its consequence. [Product scope and architecture reach the owner as researched, challenged briefs](0191-product-scope-and-architecture-reach-the-owner-as-researched-challenged-briefs.md) gets a dated note that points here.
6. **The money screen adds holds, and only holds.** `ownerKeeps` in `decision/no-default-advisor.ts` also keeps a brief when `moneyScreenHolds` in `decision/money-screen.ts` holds the screened text. The screened text joins three parts with newlines. The parts are the matched text and the reversibility line. They also include each of the five tried lines (flag, split, staged, alternative, first step). Each whitespace run then becomes one space.

   The screen holds when one of its six patterns matches.

   The first pattern covers money words: `money`, `spend`, `cost`, `invoice`, `pay`, `price`, `fee`, `subscription`, `purchase`, `buy`, `credit card`, and their forms. The second covers an amount, such as `$5` or `5 USD`. The third covers a paid plan, tier or trial. The fourth covers a domain registration or renewal. The fifth covers a server order or rental. The sixth covers a cloud bucket.

   The screen also holds when the screened text is empty after trimming. It holds when the screen throws. It does not read negation, so it holds "costs nothing".

   The door tests, the declared category and the evidence are not screened.

   With the flag off, the screen does not run.

   With the flag on, the screen also keeps a brief that the check would route to the advisor on its own. The charter matcher finds no hard limit in such a brief. It stays one-way with the owner. The same holds on the default path. A dated brief that the screen holds takes no default on silence. The screen also applies when either flag is on, so a brief doubted under `decision-doubt-to-advisor` gets the same hold.

7. **Only the owner removes or narrows a screen pattern.** The loop may add a pattern. The owner removes or narrows one ([The owner keeps only money](0222-the-owner-keeps-only-money.md) rule 5). No gate enforces this yet. The charter gate protects `reserved.ts` and `hard-limits.ts` only. The owner decides whether `money-screen.ts` joins the gate.
8. **The replay is the proof. It runs before the flag turns on.** The loop turns the flag on in `local` only after a replay on the commit that holds the screen. The replay fetches every issue that carries the label `shape:decision` or a title that starts with "Decision:". It evaluates every brief that parses, whatever its default, verdicts or hold labels.

   The replay passes when two things hold. First, the screen alone holds #2609, #3264, #3280, #3284, #3330, #3333, #3334 and #3336. Second, zero money briefs remain unkept over every parsed brief. A session that did not write the screen reads each brief that `ownerKeeps` does not keep, in full. None of these briefs may be money under [The owner keeps only money](0222-the-owner-keeps-only-money.md) rule 1.

   A money brief fails the replay. The loop then adds a pattern and runs the replay again. A change to the screened text or to `ownerKeeps` needs a new run.

## Consequences

- The owner's inbox lists fewer one-way briefs. A no-default brief whose text names no hard limit, secret path or reserved category no longer waits for the owner. The scorecard counts what the owner still keeps.
- A challenger escalation or an unreadable verdict on such a brief no longer sends it to the owner while the flag is on. The advisor reads it and decides, as [The owner keeps only money](0222-the-owner-keeps-only-money.md) already sends a doubted brief to the advisor. This is the one case where the flag widens the factory's decisions beyond the matcher. The metric below watches it through the guard.
- The idea that measures this is [idea 0133](../ideas/0133-no-default-brief-to-advisor.md). Its primary metric is the owner-routed decision count over 14 days, which must go down. Its guard is the revert rate after merge, which must not go up.
- The money screen holds some briefs that are not money. Each one stays with the owner as one-way, and the metric counts it. False holds have no limit.

## Dated note, 2026-12-07

This note closes the gaps that [Close the money-screen gaps before an advisor route turns on](https://github.com/corekraft/kore/issues/3651) lists. It follows the challenge on [Hold money briefs with the owner behind the advisor routes](https://github.com/corekraft/kore/pull/3633). It refines the matched-text rule, the pattern rule and the replay rule above. Both advisor flags stay off. No flag changes. This note does not change the charter gate.

1. **Dotted names.** A dot between two word characters does not end a match window. Before the patterns run, each such dot becomes a space. The screen holds "Register the example.com domain".
2. **Subheadings inside Options.** With either advisor flag on, the money screen reads the whole Options section. The section ends at the next brief heading. A subheading inside Options does not cut it. With both flags off, the matched text is as on main, and it stops at the first subheading. The hard-limit matcher keeps the main text under either flag, so only the money screen changes.
3. **Five more patterns.** The screen has eleven patterns now. The new patterns hold these phrases:
   - added or extra seats, and seats on a GitHub team or plan;
   - a second or extra node, and a node bought, rented or ordered;
   - a droplet;
   - a timed trial, and a trial that starts, extends, expires or converts;
   - a vendor sign-up: "sign up", "signed up", "register with".

   The bucket pattern also holds object storage and storage boxes. The words pattern also holds bill, overage and surcharge. An upgrade to a paid tier or to a team plan holds the brief.

4. **Challenger text on the advisor routes.** The doubt route and the no-default route in the inbox path also screen the text of the challengers. The screen reads the strongest counter-argument of each counted challenger verdict. It reads the body of each unreadable verdict that the route counts as doubt. If that text names money, the owner keeps the brief. The money hold on those routes reads the same text.
5. **Replay, 2026-12-07.** A one-off script ran the replay. The script only reads, and it lives outside the repository. It covered every decision issue. The label `shape:decision`, or a title that starts with "Decision:", marks one. Any state counts.
   - 168 issues matched. 131 parse. 37 do not parse.
   - The screen alone holds 52 briefs. It holds all eight issues that the replay rule names.
   - The owner keeps 124 briefs. 7 briefs are not kept.
   - The writer of the screen read the 7 briefs in full. None names money under [The owner keeps only money](0222-the-owner-keeps-only-money.md).
   - The replay rule asks for a reader who did not write the screen. A challenger on another model repeats that read before a flag turns on.
   - Before this note, the replay kept 124 and held 52. The same 7 were not kept. No parsed brief changed its route.
   - The replay ran before the scheduled default path read the whole Options section. Rule 8 asks for a new run after a change to the screened text, so the replay runs again before either flag turns on.
6. **What stays.** The replay reads brief text only, and the inbox routes in rule 4 read challenger text. The scheduled default path reads the whole Options section under either flag, as rule 2 says. Its doubt route reads the counter-arguments of counted challenger verdicts. Its no-default outcome and its dated-default recheck read brief text only. Neither advisor flag may turn on before a later change adds the challenger read to those two outcomes.

## Dated note, 2026-12-07: the screen has sixteen patterns

This note follows the dated note above. It adds five patterns to the money screen, so the screen has sixteen patterns now, not the eleven that the dated note above names. The five patterns hold money phrases that the narrower keep rule would otherwise release, such as a second volume or a recurring charge. It is the first change of the final ruling on the keep rule, which is a comment on [A no-default brief the owner does not keep goes to the advisor](https://github.com/corekraft/kore/issues/3469#issuecomment-7475412684). It is built by [Add the five money-screen patterns from the keep-rule ruling](https://github.com/corekraft/kore/issues/3773). Both advisor flags stay off. No flag changes. The charter gate does not change.

1. **Five more patterns.** Each new pattern has the `i` flag. The five hold these phrases:
   - a second, another, extra or additional box, volume or disk, and a bigger or larger box, machine, volume or disk that is not followed by "of";
   - a Hetzner volume, and block storage;
   - a size in GB or TB before a volume or disk;
   - an attached or rented volume or disk;
   - a recurring, monthly, annual, yearly, hourly, extra, additional or one-off charge, and a charge that bills us or the owner.

   The patterns add holds only. No existing pattern changed.

2. **Replay, read-only.** The screen ran over every decision issue, once with the old patterns and once with the new ones. A decision issue carries the label `shape:decision`, or a title that starts with "Decision:". 169 issues match. 133 parse. The old and new screens each hold 54 of those briefs, with the options read and without them. No brief is held only by a new pattern, so no past brief gains a hold. The replay script is a one-off and is not committed.
3. **What stays.** Rule 8 still applies. A session that did not write the screen reads each brief that `ownerKeeps` does not keep, in full, as the replay pass mark asks, before either flag turns on. This change does not do that read, and it turns no flag on.
4. **Three later patterns.** They hold a vendor add-on ("the Hetzner backup add-on"), an order to turn on Hetzner backups or snapshots, and "usage-based" or "pay-as-you-go". A challenge on [feat(harness): keep only money and charter briefs with the owner](https://github.com/corekraft/kore/pull/3813) found the first gap. A challenge on [feat(harness): hold a brief on "cost" only when it means spending](https://github.com/corekraft/kore/pull/3808) found the last one. They add holds only. Over the 133 past briefs that parse, the holds stay at 46, and no brief changes.

## Dated note, 2026-12-07, the default path

This note closes the gap that [The default path does not screen a challenger's money point](https://github.com/corekraft/kore/issues/3754) names. It builds on [fix(harness): close the money-screen gaps before an advisor route](https://github.com/corekraft/kore/pull/3657), which gave the advisor routes the challenger read. It adds the same read to the default path. No advisor flag turns on, and the charter gate, `hard-limits.ts`, `reserved.ts`, the screen patterns and `ownerKeeps` do not change.

1. **The default path screens money.** Screen on means one of three flags is on in `local`: `decision-default-money-screen` (false in `local` until its outcome is recorded), `decision-no-default-advisor`, or `decision-doubt-to-advisor`. With screen on, the default path runs the money screen before a default is taken. A two-way default or an advisor default that the screen holds becomes a one-way hold, through the existing hand-over. The no-default route keeps its gate: only the two advisor flags screen a no-default brief, so with `decision-default-money-screen` alone that brief keeps the outcome it has today.
2. **A labelled dated brief takes no default.** With screen on, a dated brief labelled `decision:one-way-wait` returns a wait, with the reason that it takes no default. Nothing is posted, relabelled or closed. A brief with no default is not changed by this rule.
3. **One text.** Every money screen call in the default rule reads one text: the brief's screened text, then the challenger text, joined with newlines, each whitespace run one space. The challenger text is the strongest counter-argument of each counted verdict on the brief's current digest, or of the verdicts it carries over a supersession chain, and the body of each unreadable verdict comment on the brief, whatever `decision-unreadable-verdict` says. Unreadable comments on the briefs it supersedes are read only while `decision-unreadable-verdict` is on, so with that flag off a money point in such a comment is not screened. This is a known limit, stated here and in the pull request. The decision's author's own verdicts are left out. The no-default route reads the same text when either advisor flag is on.
4. **The sentence in decision 6 is narrowed.** "With the flag off, the screen does not run" now covers the advisor routes only. The default path runs the screen whenever screen on holds.
5. **Accepted cost.** At least 72 of 196 past challenger counter-arguments match the screen. Some holds will not be about money. Each one stays with the owner as one-way, and the measurement below counts it.
6. **Measurement.** [The default path holds money briefs, counter-arguments included](../ideas/0136-default-path-money-screen.md) measures this change. Its proof is a comparison of every past brief with the screen off and on, which runs before any of the three flags turns on. The count of owner routes with the signal `money-screen` over 14 days is a secondary figure, and the two advisor flags move it too. The default path records one such event for each brief the screen holds. It has two guards. The revert rate after merge must not rise. The owner interrupts per week must not rise by more than the holds. Its reviewer runs on a model other than its author's, as [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule 4 requires.
7. **An edited brief drops its old verdicts.** A verdict on an earlier text of the brief is not screened, unless the brief carries that round. So if a counter-argument names money and the brief is then edited, the screen does not read that counter-argument. This is a known limit.
8. **Replay before any advisor flag turns on.** "What stays" in the [first dated note](#dated-note-2026-12-07) required the challenger read on the no-default and dated-default outcomes before either advisor flag turns on. This change adds it, so that condition holds on merge. The replay in the decision [The replay is the proof](#decision) does not run again for the two advisor flags, because the [owner waived it on 2026-12-07](https://github.com/corekraft/kore/issues/3469#issuecomment-7484362650). The comparison in [The default path holds money briefs, counter-arguments included](../ideas/0136-default-path-money-screen.md) runs before either of them turns on. The new flag turns on in `local` only after a recorded outcome.

## Dated note, 2026-12-07: "cost" holds a brief only when it means spending

The owner approved this narrowing on 2026-12-07. The approval is a [comment on the issue of this decision](https://github.com/corekraft/kore/issues/3469#issuecomment-7491264123). Only the owner can narrow a screen pattern, so this note needs that approval. No other money word changes. Both advisor flags stay off.

1. **The change.** `cost`, `costs`, `costing` and `costly` leave the words pattern. New patterns, named `COST_...`, hold them only near a spending sign. The signs are a kind of spend ("running costs"), a paid subject (a server, a vendor, an account), a period, a number, or a phrase such as "how much", "costs more", "costs nothing" or "approve the cost". A "Cost:" label also holds when the sentence before it names a paid subject, or when the label names a rising or repeated amount, such as "ongoing" or "double". "Cost" followed by a comparison or a growth word also holds, such as "costs about twice as much" or "cost: grows". One more pattern holds an annual, yearly or monthly registration or renewal.
2. **The reason.** Briefs use "Cost:" for the downside of a design option. Of the 80 past briefs that the screen held, challenger text included, 42 were held by this word alone.
3. **The comparison.** It covers the 133 decision briefs that parse. The holds go from 80 to 46. On brief text alone they go from 54 to 33. No brief gains a hold. All eight briefs that the replay rule names stay held on brief text alone.
4. **Known limit.** A brief that names a cost with no spending sign near it is not held by this word. The other patterns still read it.

## Dated note, 2026-12-07: the owner keeps only money and charter briefs

This note is the second change of the [final ruling on the keep rule](https://github.com/corekraft/kore/issues/3469#issuecomment-7475412684). The flag is `decision-keep-money-only`. It applies to `local` and it is off. Both advisor flags stay off.

1. **The rule.** With the flag and `decision-charter-matcher` on, the owner keeps a brief when one of these holds:
   - the charter matcher names a hard limit or a secret path;
   - the pattern of the `external-and-spend` category matches, and a missing entry also keeps the brief;
   - the text names a charter file, the charter gate or a charter decision;
   - the money screen holds the screened text.

   The rule reads neither the declared category nor the other reserved categories.

2. **A second challenger.** A no-default or doubted brief that the old rule keeps and this rule releases is reported as `advisor-challenger`.
3. **Flag off.** With this flag or `decision-charter-matcher` off, each outcome is as before. With both advisor flags off, this flag moves no brief.
4. **Replay.** The [comparison of every past brief](https://github.com/corekraft/kore/issues/3754#issuecomment-7489280440) covers the 133 briefs that parse. On brief text the owner keeps 45, against 124 under the old rule. No brief that the old rule releases is kept. Two sessions on another model than the author read the 88 released briefs in full, and they found no money and no charter change.
5. **Measurement.** [The owner keeps only money and charter briefs](../ideas/0137-keep-money-only.md) measures the change.
