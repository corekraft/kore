import { join } from "node:path";
import { JudgeError } from "../judge/index.js";
import {
  FACTORY_MERGE_FLAG,
  StartReview,
  type StartReviewPorts,
  type StartReviewResult,
} from "../merge-check/index.js";
import type {
  CliDeps,
  Command,
  CommandContext,
  CommandHelp,
} from "../runtime/index.js";
import { endOnHc, SessionRegistry, terminalsFor } from "../session/index.js";
import { failed, prNumber } from "./judge-shared.js";
import { localFlagOn } from "./pr-open-review.js";

const USAGE =
  "Run `harness harness start-review <pr> --head <40 hex>`, with the PR number as the operand.";

const HEAD_HEX = /^[0-9a-f]{40}$/;

const STATE_DIR = ".kore/state";
const HARNESS = "skills/bin/harness.mjs";
const STATE_LINE = /^([0-9a-f]{40})(?: (\d+))?$/;

const stateOf = (pr: number): string => `${STATE_DIR}/start-review-${pr}.txt`;
const logOf = (pr: number): string => `${STATE_DIR}/start-review-${pr}.log`;

const fix = (pr: number): string =>
  `rerun \`harness harness start-review ${pr} --head <40 hex>\` once that is done.`;

function headFromFlag(value: string | boolean | undefined, pr: number): string {
  if (value === undefined || value === "") {
    throw new JudgeError(
      `No --head flag. Give the 40 hex head of the pushed commit: rerun \`harness harness start-review ${pr} --head <40 hex>\`.`,
    );
  }
  const head = typeof value === "string" ? value.toLowerCase() : "";
  if (!HEAD_HEX.test(head)) {
    throw new JudgeError(
      `--head must be 40 hex characters, not "${String(value)}". Give the 40 hex head of the pushed commit: rerun \`harness harness start-review ${pr} --head <40 hex>\`.`,
    );
  }
  return head;
}

async function requireBundle(
  deps: CliDeps,
  root: string,
  pr: number,
): Promise<void> {
  if (!(await deps.fs.exists(join(root, HARNESS)))) {
    throw new JudgeError(
      `${HARNESS} is not built, so no review run can start for PR #${pr}. Run \`mise run harness-build\`, then ${fix(pr)}`,
    );
  }
}

async function runsReview(
  deps: CliDeps,
  root: string,
  pid: string,
  pr: number,
  head: string,
): Promise<boolean> {
  const listed = await deps.runner.run("ps", ["-o", "args=", "-p", pid], {
    cwd: root,
  });
  if (listed.code === 1 && listed.stdout.trim() === "") {
    return false;
  }
  if (listed.code !== 0) {
    throw new JudgeError(
      `Could not read pid ${pid} of the review of PR #${pr} at head ${head}: ${listed.stderr.trim() || `ps exited ${listed.code}`}. Fix that, then ${fix(pr)}`,
    );
  }
  return listed.stdout.trim().endsWith(`review run ${pr}`);
}

async function endReviewer(
  deps: CliDeps,
  pr: number,
  head: string,
): Promise<void> {
  const name = `pr${pr}-reviewer`;
  const outcome = await endOnHc(
    terminalsFor(deps),
    await SessionRegistry.open(deps),
    name,
    (text) => deps.stderr(text),
  );
  if (outcome === "ended") {
    return;
  }
  if (outcome === "left") {
    throw new JudgeError(
      `The reviewer session ${name} of the review at head ${head} is not one this harness started, so it was left running. Ask the owner to end it, then ${fix(pr)}`,
    );
  }
  throw new JudgeError(`${outcome.error}. Fix that, then ${fix(pr)}`);
}

function portsFor(
  context: CommandContext,
  root: string,
  pr: number,
): StartReviewPorts {
  const { deps } = context;
  const statePath = join(root, stateOf(pr));
  return {
    flagOn: () => localFlagOn(context, FACTORY_MERGE_FLAG),
    async lastStarted() {
      if (!(await deps.fs.exists(statePath))) {
        return undefined;
      }
      const line = (await deps.fs.readFile(statePath)).trim();
      const head = STATE_LINE.exec(line)?.[1];
      if (head === undefined) {
        throw new JudgeError(
          `${stateOf(pr)} holds "${line}", which is not a head and an optional pid, so the last review of PR #${pr} cannot be read. Delete that file, then rerun the command.`,
        );
      }
      return { head };
    },
    async stop(_pr, review) {
      await requireBundle(deps, root, pr);
      const line = (await deps.fs.readFile(statePath)).trim();
      const pid = STATE_LINE.exec(line)?.[2];
      if (pid === undefined) {
        throw new JudgeError(
          `The review of PR #${pr} at head ${review.head} has no recorded pid in ${stateOf(pr)}, so it cannot be stopped by its id. Ask the owner to stop that review, then ${fix(pr)}`,
        );
      }
      if (await runsReview(deps, root, pid, pr, review.head)) {
        const done = await deps.runner.run("kill", ["-TERM", pid], {
          cwd: root,
        });
        if (!(done.code === 0 || /No such process/.test(done.stderr))) {
          throw new JudgeError(
            `Could not stop the review of PR #${pr} at head ${review.head} (pid ${pid}): ${done.stderr.trim() || "no output"}. Fix that, then ${fix(pr)}`,
          );
        }
      }
      await endReviewer(deps, pr, review.head);
    },
    async start(_pr, head) {
      await requireBundle(deps, root, pr);
      await deps.runner.run(
        "sh",
        [
          "-c",
          `mkdir -p ${STATE_DIR} && echo "${head} $$" > ${stateOf(pr)} && exec node ${HARNESS} review run ${pr} >> ${logOf(pr)} 2>&1`,
        ],
        { cwd: root, detached: true },
      );
    },
  };
}

function summaryOf(result: StartReviewResult): string {
  if (!result.started && result.reason === "flag-off") {
    return `factory-merge is off, so no review started for PR #${result.pr} at head ${result.head}. Nothing changed.\n`;
  }
  if (!result.started) {
    return `A review of PR #${result.pr} already started at head ${result.head}. Nothing changed.\n`;
  }
  const stopped =
    result.stopped === undefined
      ? ""
      : `Stopped the review of head ${result.stopped} first. `;
  return `${stopped}Started the review of PR #${result.pr} at head ${result.head}. Its log is ${logOf(result.pr)}.\n`;
}

const help: CommandHelp = {
  purpose:
    "Starts one principles-review run for a pushed commit of a pull request, and stops the run of the older commit first, by the pid it recorded. It does nothing while the flag factory-merge is off. One commit gets one review: a second call for the same head starts nothing.",
  when: "When a commit lands on a pull request's branch, so that its review starts at the push and not after the pull request opens.",
  whenNot:
    "To review a pull request by hand, use review run. This command starts the run; the run posts the verdict itself.",
  flags: {
    head: "The 40 hex head of the pushed commit. Required. The command refuses without it, or when it is not 40 hex.",
  },
  operand: "The pull request number, a positive whole number.",
  examples: [
    {
      command: "harness harness start-review 942 --head <40 hex>",
      shows:
        "PR 942 gets one review run at that head, and the run of its older head stops first, or nothing changes while factory-merge is off",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "a review run started, or nothing changed: the flag is off or the head already has a review",
    },
    {
      code: 1,
      meaning:
        "refused: no --head, a --head that is not 40 hex, or an older review with no recorded pid to stop by id; stderr names the fix",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "writes .kore/state/start-review-<pr>.txt, starts a detached review run, and may stop the run of an older commit by its recorded pid",
  },
  seeAlso: ["review run", "review post"],
};

export const startReviewCommand: Command = {
  summary: "start the review of a pushed commit",
  options: { head: "string" },
  operand: "<pr>",
  help,
  async run(context) {
    try {
      const pr = prNumber(context.operand, USAGE);
      const head = headFromFlag(context.options["head"], pr);
      const root = await context.deps.root();
      const result = await new StartReview(portsFor(context, root, pr)).run(
        pr,
        head,
      );
      context.deps.stdout(
        context.json ? `${JSON.stringify(result)}\n` : summaryOf(result),
      );
      return 0;
    } catch (error) {
      return failed(context, error);
    }
  },
};
