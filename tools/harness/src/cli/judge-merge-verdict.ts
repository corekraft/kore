import {
  approvalFor,
  JudgeError,
  parseDeclaration,
  type Approval,
  type Carry,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { repoOf } from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";
import { carryJson, carryLines, trailFor } from "./judge-verdict.js";

export { carryJson, carryLines } from "./judge-verdict.js";

export interface Target {
  readonly repo: string;
  readonly app: boolean;
}

export async function targetOf(context: CommandContext): Promise<Target> {
  return { repo: await repoOf(context), app: await appModeOf(context) };
}

export interface Verdict {
  readonly approval: Approval;
  readonly carries: readonly Carry[];
}

export interface Scope {
  readonly context: CommandContext;
  readonly root: string;
  readonly repo: string;
  readonly pr: number;
  readonly app: boolean;
}

export async function verdictOf(scope: Scope, head: string): Promise<Verdict> {
  const { context, root, repo, pr, app } = scope;
  const hint = repoHint(app, repo);
  const trail = await trailFor(context, {
    root,
    repo,
    pr,
    rerun: `harness judge merge ${pr}${hint}`,
  });
  const carries = trail.carries ?? [];
  try {
    return {
      approval: approvalFor(trail, head, pr, {
        merge: `harness judge merge ${pr}${hint}`,
      }),
      carries,
    };
  } catch (error) {
    printCarriesOf(context, pr, carries);
    throw error;
  }
}

function printCarriesOf(
  context: CommandContext,
  pr: number,
  carries: readonly Carry[],
): void {
  if (carries.length === 0) {
    return;
  }
  const { deps, json } = context;
  deps.stdout(
    json
      ? `${JSON.stringify({ pr, merged: false, ...carryJson(carries) })}\n`
      : carryLines(carries),
  );
}

export function repoHint(app: boolean, repo: string): string {
  return app ? ` --repo ${repo}` : "";
}

function bodyOf(stdout: string, pr: number): string {
  const unreadable = new JudgeError(
    `PR #${pr} was not merged: gh printed no readable body. Check the pull request with \`gh pr view ${pr} --json body\`, then rerun \`harness judge merge ${pr}\`.`,
  );
  let body: unknown;
  try {
    body = (JSON.parse(stdout) as { body?: unknown }).body;
  } catch {
    throw unreadable;
  }
  if (typeof body !== "string") {
    throw unreadable;
  }
  return body;
}

const DECLARATION_LINE = /^\s*Safety pattern:/im;

async function patternOf(
  body: string,
  pr: number,
  releaseFallback: (() => Promise<string>) | undefined,
): Promise<string> {
  const visible = body.replace(/<!--[\s\S]*?-->/g, "");
  if (!DECLARATION_LINE.test(visible) && releaseFallback !== undefined) {
    try {
      return await releaseFallback();
    } catch (error) {
      throw new JudgeError(
        `PR #${pr} was not merged: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  const declaration = parseDeclaration(body);
  if (!declaration.ok) {
    throw new JudgeError(`PR #${pr} was not merged: ${declaration.reason}`);
  }
  return declaration.pattern;
}

export async function squashBodyOf(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  releaseFallback?: () => Promise<string>,
): Promise<string> {
  const done = await context.deps.runner.run(
    "gh",
    ["pr", "view", String(pr), "--repo", repo, "--json", "body"],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `PR #${pr} was not merged: gh could not read its body: ${done.stderr.trim()}. Check the pull request with \`gh pr view ${pr} --json body\`, then rerun \`harness judge merge ${pr}\`.`,
    );
  }
  const body = bodyOf(done.stdout, pr);
  const pattern = await patternOf(body, pr, releaseFallback);
  return `${body.trimEnd()}\n\nSafety-pattern: ${pattern}`;
}
