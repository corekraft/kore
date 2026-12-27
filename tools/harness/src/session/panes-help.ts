import type { CommandHelp } from "../runtime/index.js";

export const stopHelp: CommandHelp = {
  purpose:
    "Stops live agent panes on this host, a terminal labelled kore-session, before a host reboot, with --yes. While the kernel-reboot-in-window flag is off in the vps overlay, it stops every live agent pane except its own terminal, as it did before the flag existed. While the flag is on, outside the scheduled reboot window a session stops only the panes it created, the ones whose parent is its own terminal; while any other session's pane is live it refuses and stops nothing, so the reboot does not start over it, and --yes does not stop it. With --window, which only the scheduled reboot window uses and which refuses while the flag is off, it first reads the window that infra/hosts/vps/inventory.yaml held under kore-vps (the weekday and hour_utc of k3s_maintenance_window, in UTC). That entry was removed with kore-vps, so no window is read now and --window refuses, sending nothing, until [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes it. Where a window is read, it refuses, sending nothing, outside that window, when the grace period would end after it, or when the window cannot be read. Inside it, it stops every live agent pane: it sends each one a one-line finish-or-report notice, through the same hc send that session send uses, waits a fixed grace period of five minutes, and stops the panes still live; a pane that finished during the grace period is named and not stopped. --window needs no --yes. Without --yes outside the window, the command names each pane it would stop, stops none, and exits 1. For each pane, before it kills the terminal, it writes the pane's terminal id, name, folder, labels, parent and launch to the stop record under the main checkout's .kore/state/agent-panes/stop.json. Only a launch of the known session exec shape, whose brief is in its brief file, records its argv, so restart can run it again; every other launch is recorded with its reason and no argv. That pane is still stopped, and restart reports it for a manual step. A record that an earlier stop left is carried forward, so a rerun stops only the panes still live. A pane that cannot be killed stops the run with its cause and exit 1, and is taken back out of the record, since it is still running. A pane that is killed but cannot be removed stays recorded and counted as stopped, and the run stops there with its cause and exit 1. The panes stopped before it stay stopped and recorded. A pane that is already gone when it is killed counts as stopped. It refuses, with exit 1 and nothing stopped, when the stop record cannot be read or a live pane cannot be listed.",
  when: "Before a kernel reboot of kore-vps. The host playbook that ran this stop was removed with the kore-vps target, and no playbook calls these verbs now. [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes --window. While the flag is on and outside the window, with --yes, a session stops only the panes it created, and while a live pane that another session created exists, the stop without --yes refuses, stops none, and the reboot does not start. While the flag is off, the stop works as it did before the flag existed.",
  whenNot:
    "To stop one pane outside the window: a pane you did not start is left for its creator to close, and hc kill and hc rm are for your own panes only. To bring stopped panes back, use harness panes restart.",
  flags: {
    yes: "Confirms a stop outside the window. Without it nothing is stopped, and the command names the panes it would stop and exits 1.",
    window:
      "Runs the scheduled reboot window's stop: notice every live agent pane, wait the grace period, then stop the panes still live. It is the consent, so --yes is not needed. It refuses, and sends nothing, while the kernel-reboot-in-window flag is off, or when the window cannot be read: the kore-vps entry that held the window was removed, so no window is read now. [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes --window. Leave it out outside the window.",
  },
  examples: [
    {
      command: "harness panes stop --yes",
      shows:
        "with the kernel-reboot-in-window flag off (the default), each live agent pane except this session's own terminal named as stopped and its terminal removed; with the flag on, each pane this session created named as stopped, and while another session's pane is live, a refusal that stops nothing and exits 1. Each pane with no relaunchable launch is named with its reason and manual step, and the stop record is written; exit 0. With no live agent pane it prints that none were stopped and writes no record.",
    },
    {
      command: "harness panes stop --yes --json",
      shows:
        "one object with the stopped panes, each with its terminal and name, the notRelaunchable panes with their cause, and a failed entry when a pane could not be stopped; exit 0 when every pane stopped, 1 otherwise",
    },
    {
      command: "harness panes stop --window",
      shows:
        "refuses with exit 1 and nothing notified or stopped, since no window is held after the removal of the kore-vps host. [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes --window.",
    },
  ],
  exits: [
    { code: 0, meaning: "every live agent pane was stopped and recorded" },
    {
      code: 1,
      meaning:
        "consent was not given, a pane could not be stopped, or the stop was refused (an unreadable record, panes that cannot be listed, or --window, which refuses while no window is held; see [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249)); the cause is printed",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "with --yes, kills and removes each agent pane it stops, and writes .kore/state/agent-panes/stop.json in the main checkout; with --window, nothing is sent, because --window refuses until [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes it",
  },
  seeAlso: ["panes restart", "session prune"],
};

export const restartHelp: CommandHelp = {
  purpose:
    "Starts again each agent pane that the stop record lists, in the order they were stopped. For each pane it runs the recorded launch with hc run under the recorded name, folder and labels. The launch runs from its start, so the pane begins a new session from the same brief; it does not resume the conversation it had. A pane whose launch was recorded for a manual step is not run: restart names it with the reason and the step, and keeps it in the record. That covers a held launch, one that waits for its brief after a model check, which a restart does not repeat. The record is rewritten after each pane starts, so an interrupted restart does not start a pane again. A pane that cannot start stops the run with its cause and exit 1; the record keeps that pane and every pane after it, so a later restart starts exactly those. The record is removed once every pane has started. While the kernel-reboot-in-window flag is on, before it runs a recorded pane, restart checks whether a live terminal with that name and folder already holds it; if one does, restart runs nothing and counts the pane as started on that terminal. Restart never starts a pane the record does not list, and exits 1 while any pane is left in the record.",
  when: "After a kernel reboot, once the host is back, before the node and the releases are checked. The host playbook that ran this restart was removed with the kore-vps target, and no playbook calls these verbs now (see panes stop). [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes --window.",
  whenNot:
    "To start a session that was never stopped by panes stop: use session spawn. To discard a stop record without starting its panes, remove the file by hand on the host, and only after checking the panes it lists.",
  flags: {},
  examples: [
    {
      command: "harness panes restart",
      shows:
        "each recorded pane named as started and the record removed; exit 0. With no stop record it prints that nothing was recorded. A pane that needs a manual step is named with its step, and exit 1.",
    },
    {
      command: "harness panes restart --json",
      shows:
        "one object with the started panes, the panes not relaunched with their cause, the panes still remaining in the record, and a failed entry with its cause when one could not start",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "every recorded pane started, or there was none to start",
    },
    {
      code: 1,
      meaning:
        "a recorded pane could not be started, a recorded pane needs a manual step, or the stop record cannot be read; the record keeps the panes not yet started, and the cause is printed",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "starts each recorded pane with hc run and rewrites or removes .kore/state/agent-panes/stop.json in the main checkout",
  },
  seeAlso: ["panes stop", "session spawn"],
};
