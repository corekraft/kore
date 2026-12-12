import {
  JudgeError,
  localFlagOn,
  QUEUE_FLAG,
  runQueue,
  type Candidate,
  type QueueReport,
} from "../judge/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import { queuePorts } from "./judge-queue-ports.js";
import { failed } from "./judge-shared.js";

const QUEUE_OFF = `The judge queue is off: flag \`${QUEUE_FLAG}\` is false in the local overlay, so \`harness judge queue\` reads and posts nothing. Turn the flag on only through \`harness flag activate\`, after its activation is recorded, then rerun.`;

const SHORT_HEAD = 7;

const ref = (c: Candidate): string => `${c.repo}#${c.number}`;
const at = (c: Candidate): string =>
  `${ref(c)} at ${c.head.slice(0, SHORT_HEAD)}`;

function summaryOf(report: QueueReport): string {
  const picked =
    report.picked === undefined
      ? "picked: none"
      : `picked ${at(report.picked)}`;
  const holds = report.holds.map((hold) => `held ${at(hold)}\n`).join("");
  return `live judges: ${report.liveJudges}\n${picked}\n${holds}`;
}

async function runQueueCommand(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const root = await deps.root();
    if (!(await localFlagOn(deps.fs, root, QUEUE_FLAG))) {
      throw new JudgeError(QUEUE_OFF);
    }
    const report = await runQueue(queuePorts(deps, root));
    deps.stdout(json ? `${JSON.stringify(report)}\n` : summaryOf(report));
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

const queueHelp: CommandHelp = {
  purpose:
    "Reads the open pull requests that carry the label judge-ready in corekraft/kore and corekraft/undercurrent, while the flag judge-queue is on in the local overlay. It posts one hold on each head of a corekraft/undercurrent pull request that no earlier hold names, saying that the queue judges only corekraft/kore for now. It picks at most one head of corekraft/kore, and only while no judge session is live. It starts no judge and records no head: it reports the head it picks.",
  when: "The judge host runs it from a timer, once the judge-queue flag is on in the local overlay.",
  whenNot:
    "When one pull request needs its judge now, use `harness session spawn --role judge --pr <n>` on the judge host.",
  flags: {},
  examples: [
    {
      command: "harness judge queue",
      shows:
        "the live judge count, the head it picks for the judge, and each hold it posts",
    },
    {
      command: "harness judge queue --json",
      shows: "the same report as one JSON object, for a script to read",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the pass ran: it posted its holds and picked a head or none",
    },
    {
      code: 1,
      meaning:
        "the command was refused: the judge-queue flag is off, or GitHub or the terminal list could not be read; stderr names the fix",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads GitHub, the terminal list and the local overlay; posts one hold comment on each corekraft/undercurrent pull request for each head that no earlier hold names; starts no judge and records nothing",
  },
  seeAlso: ["judge precheck", "session spawn"],
};

export const queueCommand: Command = {
  summary:
    "read the judge-ready queue, hold undercurrent heads, and pick one head",
  options: {},
  help: queueHelp,
  run: runQueueCommand,
};

export const queueCommands: Record<string, Command> = { queue: queueCommand };
