---
summary: flag-retire-local works in local
hypothesis: With flag-retire-local on in local, harness flag retire retires proof-run-gate and keeps its local overlay entry as true, and with it off the same command refuses proof-run-gate. An older harness bundle, built before the retired mark, still reads proof-run-gate as on.
expected-outcome: With flag-retire-local off, flag retire proof-run-gate exits 1 and writes nothing. With it on, the same command exits 0, marks the catalog entry retired, keeps the local entry true and records one flag.retired event. In a clone with the retirement applied and an older bundle, flag activate verdict-carry in local exits 1 and names flag-retire-local, because the gate reads proof-run-gate as on; in a control clone with the local entry removed, the same command exits 0.
measurement: Replay on files, with no cluster, in throwaway clones under .kore/replay in one worktree. Each clone has its own bundle, built by npm --prefix tools/harness run build. Each command gets its own copy of the shared ledger through --ledger. Read the exit code and the output of each command, the files that change, and the flag.retired and flag.activated events in the copies.
safety-pattern: dark-launched
date: 2026-12-10
issue: 4683
---

# Idea 0212: flag-retire-local works in local

This idea is the replay plan for [Prove flag-retire-local works in local with a replay on files](https://github.com/corekraft/kore/issues/4683). It records no outcome. The outcome is recorded after the final commands run, under the rules of [Live proofs run on kore-vps, top cross-domain products first](../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md#refinement-2026-12-10-a-cluster-free-replay-on-files-can-prove-a-harness-flag-in-local).

The retired flag is [proof-run-gate](0200-proof-run-gate-works-in-local.md). It is a harness flag on in local, proven there by [proof-run-gate works in local](0200-proof-run-gate-works-in-local.md) and activated there in the shared ledger, so [flag retire](../../tools/harness/src/cli/flag-retire-command.ts) accepts it only while flag-retire-local is on.

## Before the run

1. The replay host is kore-agents. Each clone is a throwaway copy under `.kore/replay`, and the shared ledger is copied into `.kore/replay/ledgers` for each command. `KORE_ROOT` and `KORE_HARNESS_BUNDLE` are unset for each command.
2. The retire clones are at commit e1bce7bf2: one with flag-retire-local false in the local overlay, and one with it true.
3. The older-bundle clone is at commit 2bbb5ae6e, the parent of the commit that added the retired mark, [mark a retired flag and refuse it in activate and progress](https://github.com/corekraft/kore/pull/4615). Its catalog marks proof-run-gate `retired: true` by hand, with the same change that flag retire makes. Its local overlay keeps proof-run-gate true.
4. Two fixture records are written by hand into the docs of each activation clone. Idea 9001 is a confirmed live-run record of verdict-carry in local under the run replay-4683-run-1. Idea 9002 is a refuted live-run record of flag-retire-local in local under the same run.
5. The control clone is at 2bbb5ae6e as well. Its catalog carries the same retired mark, and its local overlay has the proof-run-gate line removed, as a retirement that dropped the entry would leave it.

## Commands and what each must print

Run each command from its clone, with `--ledger` set to the copy named here.

1. In the flag-off clone: `node skills/bin/harness.mjs flag retire proof-run-gate --ledger <copy>` prints that proof-run-gate is a harness flag, that only a feature flag retires, and that no file or ledger event was written. It exits 1.
2. In the flag-on clone: the same command prints that proof-run-gate is retired, that the local overlay keeps it true, and that a flag.retired event is recorded. It exits 0.
3. In the older-bundle clone: `node skills/bin/harness.mjs flag activate verdict-carry --environment local --ledger <copy>` refuses, naming the run replay-4683-run-1 and flag-retire-local, and leaves the overlay unchanged. It exits 1. Refusal means the gate read proof-run-gate as on.
4. In the control clone: the same command accepts verdict-carry, writes the overlay line true and records one flag.activated event for verdict-carry@local. It exits 0. Acceptance means the gate read proof-run-gate as off.
5. In the flag-on clone, with the new bundle: the same command as step 3 refuses, as in step 3. It exits 1.

## What this replay does not show

- It shows no live run. It starts no cluster, no container and no deployment.
- It does not show that the older bundle reads the flag as on, unless step 3 is run and refuses.
- It shows nothing about an environment other than local.
- It shows nothing about a retirement of a feature flag, or of a flag that another flag names in requires.
