import { join } from "node:path";
import {
  type Candidate,
  JUDGE_LABEL,
  QUEUE_FLAG,
  QUEUE_REPOSITORIES,
  judgeBrief,
  judgedLine,
  localFlagOn,
  nextCandidate,
  parseCandidates,
  parseJudged,
} from "../judge/index.js";
import type {
  Command,
  CommandContext,
  CommandHelp,
  CliDeps,
} from "../runtime/index.js";
import { terminalsFor } from "../session/index.js";
import { FAILED } from "./judge-shared.js";

const HARNESS = "skills/bin/harness.mjs";
const LEDGER = ".kore/state/judge-queue-heads.txt";

async function listCandidates(
  deps: CliDeps,
  root: string,
): Promise<Candidate[] | string> {
  const candidates: Candidate[] = [];
  for (const repo of QUEUE_REPOSITORIES) {
    const listed = await deps.runner.run(
      "gh",
      [
        "pr",
        "list",
        "--repo",
        repo,
        "--label",
        JUDGE_LABEL,
        "--state",
        "open",
        "--json",
        "number,headRefOid",
      ],
      { cwd: root },
    );
    const parsed =
      listed.code === 0 ? parseCandidates(repo, listed.stdout) : undefined;
    if (parsed === undefined) {
      return `Could not list the pull requests labelled \`${JUDGE_LABEL}\` in ${repo} (${listed.stderr.trim() || "gh printed no list"}). Check \`gh auth status\`, then run the queue again.`;
    }
    candidates.push(...parsed);
  }
  return candidates;
}

async function liveJudges(deps: CliDeps): Promise<number | string> {
  const listed = await terminalsFor(deps).list({ labels: { role: "judge" } });
  return "error" in listed
    ? listed.error.message
    : listed.filter((terminal) => terminal.state === "live").length;
}

async function runQueue(context: CommandContext): Promise<number> {
  const { deps } = context;
  const root = await deps.root();
  if (!(await localFlagOn(deps.fs, root, QUEUE_FLAG))) {
    deps.stderr(
      `The judge queue is off: the flag \`${QUEUE_FLAG}\` is off in the local overlay, so it starts no judge. Turn the flag on in the local overlay to run the queue.\n`,
    );
    return FAILED;
  }
  const listed = await listCandidates(deps, root);
  if (typeof listed === "string") {
    deps.stderr(`${listed}\n`);
    return FAILED;
  }
  const live = await liveJudges(deps);
  if (typeof live === "string") {
    deps.stderr(
      `Could not list the live judges (${live}). Check the hc terminals, then run the queue again.\n`,
    );
    return FAILED;
  }
  if (live > 0) {
    deps.stdout(
      "A judge is live, so the queue starts no judge until it ends.\n",
    );
    return 0;
  }
  const ledger = join(root, LEDGER);
  const judged = parseJudged(
    (await deps.fs.exists(ledger)) ? await deps.fs.readFile(ledger) : "",
  );
  const next = nextCandidate(listed, judged);
  if (next === undefined) {
    deps.stdout(
      `No pull request labelled \`${JUDGE_LABEL}\` has a head that no judge has judged.\n`,
    );
    return 0;
  }
  return await startJudge({ deps, root, ledger, next });
}

async function startJudge({
  deps,
  root,
  ledger,
  next,
}: {
  deps: CliDeps;
  root: string;
  ledger: string;
  next: Candidate;
}): Promise<number> {
  const name = `judge-pr${next.number}-${next.head.slice(0, 7)}`;
  const started = await deps.runner.run(
    "node",
    [
      join(root, HARNESS),
      "session",
      "spawn",
      "--role",
      "judge",
      "--name",
      name,
      "--pr",
      String(next.number),
      "--brief",
      judgeBrief(next.number),
    ],
    { cwd: root },
  );
  if (started.code !== 0) {
    deps.stderr(
      `The judge for pull request ${next.number} of ${next.repo} did not start: ${started.stderr.trim() || started.stdout.trim()}. Its head is not recorded, so the next run tries it again.\n`,
    );
    return FAILED;
  }
  await deps.fs.appendFile(ledger, judgedLine(next));
  deps.stdout(
    `Started the judge for pull request ${next.number} of ${next.repo} on head ${next.head}.\n`,
  );
  return 0;
}

const queueHelp: CommandHelp = {
  purpose:
    "Starts one judge for the next pull request labelled judge-ready in corekraft/kore or corekraft/undercurrent whose head no judge has judged. It asks GitHub only for each number and head, so no body or comment text reaches the brief, which is one constant line with the number. It starts no judge while a judge is live, and records a head only once its judge starts. It starts nothing while the flag judge-queue is off in the local overlay, and it judges only corekraft/kore.",
  when: "The judge host runs it, after the flag judge-queue is on in the local overlay.",
  whenNot:
    "On any other host, where the spawn gate refuses a judge. A lane lead asks for a judge by adding the label judge-ready.",
  flags: {},
  examples: [
    {
      command: "harness judge queue",
      shows:
        "starts one judge for the next labelled head, or says why none starts",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "a judge started, or nothing was due: a judge is live or every head is judged",
    },
    {
      code: 1,
      meaning:
        "the flag is off, a list could not be read, or a judge was refused; stderr names the fix",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads GitHub and the live hc terminals, starts one judge session, and appends the head to .kore/state/judge-queue-heads.txt",
  },
  seeAlso: [],
};

export const judgeQueueCommands: Record<string, Command> = {
  queue: {
    summary:
      "start one judge for the next judge-ready pull request whose head is not judged",
    options: {},
    help: queueHelp,
    run: runQueue,
  },
};
