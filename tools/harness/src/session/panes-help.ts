import type { CommandHelp } from "../runtime/index.js";

export const stopHelp: CommandHelp = {
  purpose:
    "Stops every live agent pane on this host, a terminal labelled kore-session, before a host reboot. It needs --yes: without it the command names each live agent pane it would stop, stops none, and exits 1. For each pane, before it kills the terminal, it writes the pane's terminal id, name, folder, labels and launch (the argv hc recorded for it, without hc's own herdr.* labels) to the stop record under the main checkout's .kore/state/agent-panes/stop.json, so restart can run that same launch again. A launch that names a secret, a secret-named variable or flag or a token-shaped value, is recorded with its reason instead of its argv, so no secret reaches the record; that pane is still stopped, and restart reports it for a manual step. A record that an earlier stop left is carried forward, so a rerun stops only the panes still live. A pane that cannot be killed stops the run with its cause and exit 1, and is taken back out of the record, since it is still running. A pane that is killed but cannot be removed stays recorded and counted as stopped, and the run stops there with its cause and exit 1. The panes stopped before it stay stopped and recorded. A pane that is already gone when it is killed counts as stopped. It refuses, with exit 1 and nothing stopped, when the stop record cannot be read or a live pane cannot be listed.",
  when: "Before a kernel reboot of kore-vps, with --yes. The host playbook infra/hosts/vps/reboot.yaml is not wired to this command yet: it calls kore-agent-panes, which is not delivered, and passes no --yes. Until that is wired, its reboot does not stop panes through this command.",
  whenNot:
    "To stop one pane, or a pane you did not start: use hc kill and hc rm on its terminal. To bring stopped panes back, use harness panes restart.",
  flags: {
    yes: "Confirms the stop. Without it nothing is stopped, and the command names the panes it would stop and exits 1.",
  },
  examples: [
    {
      command: "harness panes stop --yes",
      shows:
        "each live agent pane named as stopped and its terminal removed, each pane that has no relaunchable launch named with its reason and manual step, and the stop record written; exit 0. With no live agent pane it prints that none were stopped and writes no record.",
    },
    {
      command: "harness panes stop --json",
      shows:
        "one object with the stopped panes, each with its terminal and name, the notRelaunchable panes with their cause, and a failed entry when a pane could not be stopped; exit 0 when every pane stopped, 1 otherwise",
    },
  ],
  exits: [
    { code: 0, meaning: "every live agent pane was stopped and recorded" },
    {
      code: 1,
      meaning:
        "consent was not given, a pane could not be stopped, or the stop was refused (an unreadable record, or panes that cannot be listed); the cause is printed",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "kills and removes each live agent pane terminal, and writes .kore/state/agent-panes/stop.json in the main checkout",
  },
  seeAlso: ["panes restart", "session prune"],
};

export const restartHelp: CommandHelp = {
  purpose:
    "Starts again each agent pane that the stop record lists, in the order they were stopped. For each pane it runs the recorded launch with hc run under the recorded name, folder and labels. The launch runs from its start, so the pane begins a new session from the same brief; it does not resume the conversation it had. A pane whose launch was recorded for a manual step is not run: restart names it with the reason and the step, and keeps it in the record. That covers a held launch, one that waits for its brief after a model check, which a restart does not repeat. The record is rewritten after each pane starts, so an interrupted restart does not start a pane again. A pane that cannot start stops the run with its cause and exit 1; the record keeps that pane and every pane after it, so a later restart starts exactly those. The record is removed once every pane has started. Restart never starts a pane the record does not list, and exits 1 while any pane is left in the record.",
  when: "After a kernel reboot, once the host is back, before the node and the releases are checked. The host playbook infra/hosts/vps/reboot.yaml is not wired to this command yet (see panes stop).",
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
