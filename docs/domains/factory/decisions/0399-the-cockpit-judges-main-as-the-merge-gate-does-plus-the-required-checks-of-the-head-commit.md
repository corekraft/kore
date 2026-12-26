---
status: accepted
summary: The cockpit judges main with the reading of the merge gate plus the required checks of the head commit, and an unknown state is never green.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0399: The cockpit judges main as the merge gate does, plus the required checks of the head commit

Source: [Undercurrent Cockpit Plan § The Factory Band And The Agent Statistics](../../../../infra/plans/24-undercurrent-cockpit.md#step-16-the-factory-band-and-the-agent-statistics)

Builds on: [A merge waits while main is red, and only a rerun or a repair pull request clears the red state](0267-a-merge-waits-while-main-is-red-and-only-a-rerun-or-a-repair-pull-request-clears-the-red-state.md), which sets the reading of the merge gate

## Context

The top line of Undercurrent shows the state of main. The factory record of the cockpit took that state from the newest finished full run and the newest finished push run. The merge gate reads main in a different way, and so the two did not agree.

On 2026-12-24 the factory record showed main green. At that time, attempt 3 of the check run of the head commit waited in the queue. [The cockpit top line can show main green while the merge gate holds it red](https://github.com/corekraft/kore/issues/8944) records that fault.

The reading of the merge gate alone does not show that main passed. For the gate, a first attempt that still runs does not make main red. So a merge does not wait for the run of the merge before it.

## Decision

The cockpit judges main as the merge gate does, and it also reads the required checks of the head commit.

1. **One reading of red push runs.** The cockpit uses `readMainRed`, the reading of the merge gate. No other rule makes main red from a push run.
2. **The required checks.** The cockpit reads the check names from the rules of main on GitHub. It reads the check runs with those names on the head commit of main.
3. **Red.** The merge gate holds a run. Or a required check of the head commit failed, timed out, was cancelled, did not start or needs an action. The gate also holds a rerun of the check workflow that still runs.
4. **Unknown.** No condition of item 3 applies, and item 6 or one of these applies.
   - The cockpit cannot read the gate, the rules, the push runs or a check.
   - The rules name no required check.
   - A required check is missing, still runs or is stale.
   - Each run of a required check has the conclusion skipped or neutral.
5. **Green.** No condition of item 3, 4 or 6 applies. Each required check of the head commit passed. An unknown state is never green.
6. **The push workflow of the same name.** A passed check does not count while a push workflow of its name runs on the head commit. It also does not count when a push run of that workflow ended without success. Such a run may not have posted its checks. The release workflow posts a check with the name `integration` too. So one passed check of that name does not show that the integration workflow passed.
7. **A skipped check run.** A skipped or neutral check run does not count against a passed run of the same name.
8. **The cause.** When the state is unknown, `harness cockpit factory-publish` prints the causes on stderr, each with a next step.

**Why the screen says unknown.** The merge gate counts a failed read as red, because a wrong green lets a merge through. The screen decides nothing, so it says "unknown" and names the cause. A red on the screen would claim a fault that nobody saw.

## Consequences

- A failed full run alone does not turn the line red, because the gate does not hold main red for it. The link to the run stays in the record.
- The line does not show green while the checks of a new head commit run. In that time the gate can let a merge through.
- One reading of the state adds five calls to the GitHub REST API beside the calls of the gate. A new required check adds one call.
- Item 6 covers only a required check that has a push workflow with the same name. The check `scan` has none. A change of such a workflow name needs a change of this rule.
