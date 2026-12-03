import type { CommandHelp } from "../runtime/index.js";

export const stopHelp: CommandHelp = {
  purpose:
    "Stops every live agent pane on this host, a terminal labelled kore-session, before a host reboot. For each pane it kills the terminal, then removes it, and writes the pane's terminal id, name, folder and labels to the stop record under the main checkout's .kore/state/agent-panes/stop.json as soon as it is killed, so restart can start it again. It prints each pane it stopped, or with --json one object with the stopped panes and, when a pane could not be stopped, that pane and its cause. A pane that cannot be killed or removed stops the run with its cause and exit 1; the panes stopped before it stay stopped and recorded. It refuses, with exit 1 and nothing stopped, while the stop record still lists panes that were not restarted, or when the record cannot be read, so a stop never overwrites a record that restart still needs.",
  when: "Before a kernel reboot of kore-vps, from the host playbook reboot.yaml, which runs it before the reboot and runs panes restart after it.",
  whenNot:
    "To stop one pane, or a pane you did not start: use hc kill and hc rm on its terminal. To bring stopped panes back, use harness panes restart.",
  flags: {},
  examples: [
    {
      command: "harness panes stop",
      shows:
        "each live agent pane named as stopped and its terminal removed, and the stop record written; exit 0. With no live agent pane it prints that none were stopped and writes no record.",
    },
    {
      command: "harness panes stop --json",
      shows:
        "one object with the stopped panes, each with its terminal and name, and a failed entry when a pane could not be stopped; exit 0 when every pane stopped, 1 otherwise",
    },
  ],
  exits: [
    { code: 0, meaning: "every live agent pane was stopped and recorded" },
    {
      code: 1,
      meaning:
        "a pane could not be stopped, or the stop was refused (an unrestarted stop record, an unreadable record, or panes that cannot be listed); the cause is printed",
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
    "Starts again only the agent panes that the stop record lists, in the order they were stopped, and removes the record once every one has started. With no stop record it starts nothing and exits 0. A pane that cannot be started stops the run with its cause and exit 1; the record is rewritten to keep that pane and every pane after it, so a later restart starts exactly those. It never starts a pane the record does not list.",
  when: "After a kernel reboot, from the host playbook reboot.yaml, once the host is back, before the node and the releases are checked.",
  whenNot:
    "To start a session that was never stopped by panes stop: use session spawn. To discard a stop record without starting its panes, remove the file by hand on the host, and only after checking the panes it lists.",
  flags: {},
  examples: [
    {
      command: "harness panes restart",
      shows:
        "each recorded pane named as started and the record removed; exit 0. With no stop record it prints that nothing was recorded.",
    },
    {
      command: "harness panes restart --json",
      shows:
        "one object with the started panes, the panes still remaining in the record, and a failed entry with its cause when one could not start",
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
        "a recorded pane could not be started, or the stop record cannot be read; the record keeps the panes not yet started, and the cause is printed",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "starts each recorded pane and rewrites or removes .kore/state/agent-panes/stop.json in the main checkout",
  },
  seeAlso: ["panes stop", "session spawn"],
};
