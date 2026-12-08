---
status: accepted
summary: The scheduled reboot window may stop other sessions' agent panes, after a one-line notice and a fixed grace period, and restart checks a recorded pane is not live before it relaunches it. Outside the window a session still closes only its own panes.
date: 2026-12-07
last-verified: 2026-12-07
---

# ADR 0234: The scheduled reboot window stops other sessions' terminals after a notice and a grace period

Refines: [Agent sessions follow hc's model behind a terminals port](0178-agent-sessions-follow-hc-s-model-behind-a-terminals-port.md), point 4 ("The harness cleans up only what it started") and point 5 ("Status is reported, and waits do not poll"), for the scheduled reboot window only. Point 5 yields for the window's grace wait, because `hc wait` returns while a pane is still live, so the wait is repeated after a one-second pause taken through the injected clock, never a timer.

Source: [Who may stop agent panes that the stopping session did not create](https://github.com/corekraft/kore/issues/3293), decided by the advisor on 2026-12-06 under [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md).

## Status

Accepted on 2026-12-06 by the advisor's decision on the question linked above. The code that carries it is the window stop of `harness panes stop --window` and the liveness check of `harness panes restart`. No feature flag gates the window stop. The reboot playbook's own flag, `kernel-reboot-in-window`, stays off, and the playbook still refuses to run while it is off.

## Context

A kernel reboot of kore-vps ends every agent pane on the host. Until this decision, a session closed only the terminals it created, so a reboot that ran over another session's live pane had no clean close: the pane was cut off by the power-off, and its conversation was lost with no record that restart could use.

The stop command already wrote a stop record and relaunched each pane from its recorded launch. Before this decision it stopped every live agent pane when it was given `--yes`, whichever session had started it. That broke the rule that a session closes only what it created, and the decision asked for that rule to hold outside the window.

## Decision

1. **The window is the only place a session may stop a pane it did not create.** The scheduled reboot window runs `harness panes stop --window`. Outside the window, including the host playbook's override, `harness panes stop` closes only the panes whose parent is the session's own terminal. A live pane that another session created makes the stop refuse, names the pane, and stops nothing.
2. **The window stop runs in a fixed order.** It lists the live agent panes. It sends each one a single-line notice, through the same hc send that `session send` uses, starting with a sender line because no hc tag reaches a pane the wrapper stops, and asking the pane to finish and report. It waits one fixed grace period, five minutes, measured from one deadline for all the panes. A wait that ends while the pane is still live is waited on again after a one-second pause, so a pane is never stopped before the deadline. It then stops each pane still live, recording each one in the stop record before it kills it. A pane that finished during the grace period is named and not stopped.
3. **A pane that will not stop fails the call.** The window stop does not go on past a pane it could not kill, and it rolls that pane back out of the record, so the reboot playbook does not reboot over it.
4. **The window needs no `--yes`.** The window is the consent, and the consent holds only inside the window. Before it sends anything, the window stop reads the weekday and hour UTC that `infra/hosts/vps/inventory.yaml` names for `kore-vps`, as the playbook reads them, and refuses, sending nothing and stopping nothing, outside that window or when the window cannot be read. `--yes` keeps its meaning outside the window.
5. **Restart checks liveness before it relaunches.** A recorded pane whose name a live terminal already holds, in the same folder and under the same session label, is not run again. Restart rebinds the session to that terminal and counts the pane as started. A liveness check that hc cannot answer stops the pane with its cause, and nothing is started.
6. **The rule in AGENTS.md now names this exception.** "Close only your own terminals" keeps its rule and records that the scheduled reboot window is the one exception.

## Consequences

- A reboot in the window can end a session's work only after that session has had the notice and the grace period. Work a session does not finish in five minutes is cut off, as a reboot cuts it off today, but its pane is recorded and restart can start it again from its brief.
- Outside the window the stop cannot close another session's pane, so the playbook's stop without `--yes` refuses while such a pane is live, and the reboot does not start.
- The grace period is a constant in the harness, not a flag. A change to its length is a code change, and this ADR records the length it was set to.
- The reboot playbook is not wired here. Wiring it to `--window` belongs to the playbook's own change, which stays behind its flag.
