---
summary: A send-back is friction: the judge names whether a deterministic check or clearer instructions could have prevented it, and the retro files each one as an idea
hypothesis: Each judge send-back names one friction cause: check, instructions or judgment. A check cause names the deterministic check that can stop the fault before the writer says done. An instructions cause names the agent definition or brief that a smaller model needs in clearer words. A judgment cause means that only a judge can find the fault. The retro files each check and instructions cause as an idea, so send-backs per merged change fall.
expected-outcome: Send-backs per merged change fall from the baseline of 95 in 1629, and lead time per merged change does not rise.
measurement: Read sendBacksPerMergedChange.current in harness flow report for 28 days from the day send-back-cause goes on in local, with leadTimePerMergedChange.current as the guard metric. Also count the send-back events by cause, and count the ideas that the retro files from them.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
issue: https://github.com/corekraft/kore/issues/3956
---

# Idea 0152: Each judge send-back names its friction cause, and the retro turns it into a check or clearer instructions

## Why

A send-back is friction. The writer and the judge both do the work again, and the change waits. Each send-back can show one of two gaps in the loop. A deterministic check can find the fault before the writer says done. Or the writer's instructions are not clear, so a smaller model cannot do the work. The judge sees the fault first, so the judge names the gap.

## Baseline

On 2026-12-08 the shared ledger holds 102 send-back events. By category: wrong-statement 31, no category 22, pattern-mismatch 13, rule-break 9, failed-check 8, missing-proof 7, other 5, conflict 4, declaration 2, scope 1. Some of them look mechanical. Examples are a failed check when the writer says done and a branch that conflicts with main. Other examples are a body with no safety pattern line and a test-budget failure.

## Design

1. `judge send-back` gets two new options, `--cause check|instructions|judgment` and `--fix "<one line>"`. The fix names the check to add, or the file and the instruction to change. The send-back event records them beside the category. With the `send-back-cause` flag off, the command refuses the options and nothing changes.
2. With the flag on, the command requires `--cause`. The judge definition tells the judge how to select the cause. A cause of check or instructions also needs `--fix`.
3. `harness hook retro-scan` lists the send-backs by cause and fix. The retro skill files each repeated check or instructions fix as one idea.
4. `harness flow report` counts the send-backs by cause.

## Out of scope

The judge does not build the check or change the instructions. The retro files an idea, and the delivery loop builds it.

## Analysis before capture

On 2026-12-08 an analysis read all 449 judge send-backs on 1,937 pull requests. It merged them into 25 root-cause families. It then replayed a prototype of each top check at the sent-back heads and at 60 clean heads. The report is on [the issue of this idea](https://github.com/corekraft/kore/issues/3956#issuecomment-7529009211). Each finding is a child idea of this one: its parent field names this idea.

Two changes to the design come from it:

- The cause that a send-back records uses the 25 families as its vocabulary, not free text.
- Before the factory builds a check that a cause names, it replays the check on past send-back heads and on clean heads. It builds the check only when the check catches at least half of its family and flags at most 3 of 60 clean pull requests.

Capture starts after the first checks of the analysis are on, so the baseline shows what remains.
