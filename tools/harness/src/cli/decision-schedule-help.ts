import type { CommandHelp } from "../runtime/index.js";

export const decisionScheduleHelp: CommandHelp = {
  purpose:
    "Runs the three decision commands in order: decision answer and decision inbox with no flags, then decision default with --start-advisors, which starts sessions only while the decision-start-advisor flag is on. The hourly timer on kore-agents runs it, so no session has to. It runs only while the local overlay's decision-schedule flag is on. With the flag off it prints that nothing runs and exits 0. With it on, a command that fails (exit 1) or throws is named with its exit code, and its cause is already on stderr; the next command still runs, and the run exits 1 at the end. With --json it prints one object instead of the step lines: flagOn (whether decision-schedule is on), failed (whether any step exited non-zero or threw), and steps, each with name, exitCode (null when the step threw) and error when it threw; the steps still run, and a thrown error is still rethrown after the object is printed. A rerun finishes the work without posting twice: each command checks what is already on the issue or in the block before it writes.",
  when: "The kore-agents timer runs it once an hour. An operator who needs a pass now runs `systemctl start kore-decision-schedule.service` on kore-agents, which systemd serializes with the timer.",
  whenNot:
    "When the owner wants one decision answered or defaulted: neither decision answer nor decision default targets one decision, each acts on every eligible decision, so running either beside the timer can double up. To run a pass now, run systemctl start kore-decision-schedule.service on kore-agents, which systemd serializes with the timer. With decision-schedule off, the run does nothing.",
  flags: {},
  examples: [
    {
      command: "harness decision schedule",
      shows:
        "with decision-schedule off, one line that nothing runs; with it on, a line that names each command before its output, and a line for each command that fails",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the flag is off and nothing ran, or the flag is on and all three commands exited 0",
    },
    {
      code: 1,
      meaning:
        "the local overlay is malformed (nothing ran), or at least one of the three commands failed or threw; the others still ran",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "Only through the three commands it runs, each with its own effects. Nothing runs when decision-schedule is off.",
  },
  seeAlso: [
    "decision answer",
    "decision inbox",
    "decision default",
    "flag activate",
  ],
};
