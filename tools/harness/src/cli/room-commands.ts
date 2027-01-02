import {
  NO_ROOM_EXIT,
  checkRoom,
  machinePorts,
} from "../attached-results/index.js";
import type { Command, CommandHelp } from "../runtime/index.js";

const roomHelp: CommandHelp = {
  purpose:
    "Says whether this machine has room for one more run. It reads the 1-minute load and the free memory, and answers at once. The reason names both readings and both limits.",
  when: "When a run is about to start and other runs may keep the machine busy.",
  whenNot:
    "When you need the state of a pull request or a session; use pr checks or session wait.",
  flags: {},
  examples: [
    {
      command: "harness harness room",
      shows:
        "Room: the machine has room, with the load, the limit, the free memory and the minimum; exit 0",
    },
    {
      command: "harness harness room --json",
      shows:
        "the whole verdict as one JSON object, with room false and exit 75 when the machine is busy",
    },
  ],
  exits: [
    { code: 0, meaning: "the machine has room" },
    {
      code: NO_ROOM_EXIT,
      meaning: "the machine has no room; run the command again later",
    },
  ],
  effects: {
    kind: "read-only",
    detail: "reads the load and the free memory and changes nothing",
  },
  seeAlso: ["status"],
};

export const roomCheck: Command = {
  summary: "say whether the machine has room for a run",
  help: roomHelp,
  run({ json, deps }) {
    const verdict = checkRoom(machinePorts);
    deps.stdout(json ? `${JSON.stringify(verdict)}\n` : `${verdict.reason}\n`);
    return Promise.resolve(verdict.exit);
  },
};
