import { evidenceArguments } from "../evidence/index.js";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { repoOf } from "./judge-shared.js";
import { writerLineOnBody } from "./pr-evidence-author-line.js";

export const EVIDENCE_WORKFLOW = "evidence.yml";

const REF = "main";
const POLL_MS = 15_000;
const FIND_POLLS = 40;
const RUN_POLLS = 240;
const INPUT_LIMIT = 60_000;

export interface ActionsRequest {
  readonly commands: readonly string[];
  readonly tests: readonly string[];
  readonly diagram?: { readonly text: string };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : "";

function argumentsOf(request: ActionsRequest): string {
  const list = [
    ...request.commands.flatMap((command) => ["--run", command]),
    ...request.tests.flatMap((test) => ["--test", test]),
    ...(request.diagram === undefined
      ? []
      : ["--diagram", request.diagram.text]),
  ];
  const text = JSON.stringify(list);
  evidenceArguments(text);
  if (text.length > INPUT_LIMIT) {
    throw new JudgeError(
      `The evidence arguments are ${text.length} characters, and one workflow dispatch carries at most ${INPUT_LIMIT}. Shorten the diagram or the commands, then rerun harness pr evidence.`,
    );
  }
  return text;
}

const HINT = `Check that ${EVIDENCE_WORKFLOW} is on main and that \`gh auth status\` can run workflows, then rerun.`;

async function gh(
  context: CommandContext,
  args: string[],
  failure: string,
): Promise<string> {
  const { deps } = context;
  const done = await deps.runner.run("gh", args, { cwd: await deps.root() });
  if (done.code !== 0) {
    throw new JudgeError(`${failure}: ${done.stderr.trim()}. ${HINT}`);
  }
  return done.stdout;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new JudgeError(
      `gh returned unreadable output for the evidence workflow. ${HINT}`,
    );
  }
}

async function findRun(
  context: CommandContext,
  repo: string,
  title: string,
): Promise<number> {
  for (let poll = 0; poll < FIND_POLLS; poll += 1) {
    const rows = parsed(
      await gh(
        context,
        [
          "run",
          "list",
          "--repo",
          repo,
          "--workflow",
          EVIDENCE_WORKFLOW,
          "--event",
          "workflow_dispatch",
          "--branch",
          REF,
          "--json",
          "databaseId,displayTitle",
          "--limit",
          "30",
        ],
        "gh run list failed",
      ),
    );
    const own = (Array.isArray(rows) ? rows : [])
      .filter(isRecord)
      .find((row) => row["displayTitle"] === title);
    if (own !== undefined && typeof own["databaseId"] === "number") {
      return own["databaseId"];
    }
    await context.deps.clock.sleep(POLL_MS);
  }
  throw new JudgeError(
    `No evidence workflow run named "${title}" appeared within ${(FIND_POLLS * POLL_MS) / 60_000} minutes. Look at the runs of ${EVIDENCE_WORKFLOW} with \`gh run list --workflow ${EVIDENCE_WORKFLOW}\`, then rerun.`,
  );
}

async function settled(
  context: CommandContext,
  repo: string,
  id: number,
): Promise<{ url: string; conclusion: string }> {
  for (let poll = 0; poll < RUN_POLLS; poll += 1) {
    const view = parsed(
      await gh(
        context,
        [
          "run",
          "view",
          String(id),
          "--repo",
          repo,
          "--json",
          "status,conclusion,url",
        ],
        "gh run view failed",
      ),
    );
    if (isRecord(view) && view["status"] === "completed") {
      return {
        url: textOf(view["url"]),
        conclusion: textOf(view["conclusion"]),
      };
    }
    await context.deps.clock.sleep(POLL_MS);
  }
  throw new JudgeError(
    `The evidence workflow run ${id} is still running after ${(RUN_POLLS * POLL_MS) / 60_000} minutes. Read its status with \`gh run view ${id} --json status,conclusion\` once a minute until it is completed, then read its result.`,
  );
}

export async function evidenceOnActions(
  context: CommandContext,
  pr: number,
  request: ActionsRequest,
): Promise<number> {
  const { deps, json } = context;
  const args = argumentsOf(request);
  await writerLineOnBody(context, pr);
  const repo = await repoOf(context);
  const nonce = deps.clock.now().getTime().toString(36);
  const inputs = {
    pr: String(pr),
    args,
    nonce,
    role: deps.env["KORE_ROLE"] ?? "",
    agent: deps.env["KORE_AGENT"] ?? "",
  };
  await gh(
    context,
    [
      "workflow",
      "run",
      EVIDENCE_WORKFLOW,
      "--repo",
      repo,
      "--ref",
      REF,
      ...Object.entries(inputs).flatMap(([name, value]) => [
        "-f",
        `${name}=${value}`,
      ]),
    ],
    `gh workflow run ${EVIDENCE_WORKFLOW} failed`,
  );
  const id = await findRun(context, repo, `evidence PR ${pr} ${nonce}`);
  const { url, conclusion } = await settled(context, repo, id);
  deps.stdout(
    json
      ? `${JSON.stringify({ pr, run: id, url, conclusion })}\n`
      : `Evidence workflow run ${url} for PR #${pr} concluded ${conclusion}.${conclusion === "success" ? "" : ` Read its log with \`gh run view ${id} --log-failed\`.`}\n`,
  );
  return conclusion === "success" ? 0 : 1;
}
