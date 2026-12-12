import { changeOf, profileOf, type Profile } from "../evidence/index.js";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";

export interface NextStep {
  command?: string;
  warning?: string;
}

interface View {
  body: string;
  labels: string[];
  paths: string[];
}

function shellWord(text: string): string {
  return /^[\w@%+=:,./-]+$/.test(text)
    ? text
    : `'${text.replaceAll("'", "'\\''")}'`;
}

export function nextEvidenceCommand(
  pr: number,
  profile: Pick<Profile, "diagram" | "proof">,
  commands: readonly string[],
): string {
  const runs = commands.length === 0 ? ["<command>"] : commands;
  return [
    "harness",
    "pr",
    "evidence",
    String(pr),
    ...runs.flatMap((run) => ["--run", shellWord(run)]),
    ...(profile.diagram ? ["--diagram", "<file>"] : []),
    ...(profile.proof === "tests" ? ["--test", shellWord("<command>")] : []),
  ].join(" ");
}

export function prOf(url: string): { repo: string; pr: number } | undefined {
  const match = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)\/?$/.exec(url);
  if (match?.[1] === undefined || match[2] === undefined) {
    return undefined;
  }
  return { repo: match[1], pr: Number(match[2]) };
}

function fieldsOf(list: unknown, key: string): string[] {
  if (!Array.isArray(list)) {
    return [];
  }
  return list.flatMap((entry: unknown) => {
    const value =
      typeof entry === "object" && entry !== null
        ? Reflect.get(entry, key)
        : undefined;
    return typeof value === "string" ? [value] : [];
  });
}

function rerunHint(pr: number): string {
  return `Run harness pr evidence ${pr} --run <command>... --diagram <file> --test '<command>'... by hand, with the --diagram and --test its profile needs.`;
}

function viewOf(stdout: string, pr: number): View {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    parsed = undefined;
  }
  const record =
    typeof parsed === "object" && parsed !== null ? parsed : undefined;
  const body = record === undefined ? undefined : Reflect.get(record, "body");
  if (record === undefined || typeof body !== "string") {
    throw new JudgeError(
      `The evidence line was not printed: gh returned unreadable output for PR #${pr}. ${rerunHint(pr)}`,
    );
  }
  return {
    body,
    labels: fieldsOf(Reflect.get(record, "labels"), "name"),
    paths: fieldsOf(Reflect.get(record, "files"), "path"),
  };
}

async function readView(
  context: CommandContext,
  pr: number,
  repo: string,
  root: string,
): Promise<View> {
  const done = await context.deps.runner.run(
    "gh",
    ["pr", "view", String(pr), "--repo", repo, "--json", "body,labels,files"],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `The evidence line was not printed: gh pr view failed for PR #${pr}: ${done.stderr.trim()}. ${rerunHint(pr)}`,
    );
  }
  return viewOf(done.stdout, pr);
}

export async function nextAfterOpen(
  context: CommandContext,
  url: string,
  commands: readonly string[],
): Promise<NextStep> {
  const opened = prOf(url);
  if (opened === undefined) {
    return {};
  }
  const { pr, repo } = opened;
  try {
    const root = await context.deps.root();
    const view = await readView(context, pr, repo, root);
    const change = await changeOf(
      context.deps.runner,
      { pr, repo, root },
      view.paths,
    );
    const profile = profileOf(view.labels, view.body, change);
    return { command: nextEvidenceCommand(pr, profile, commands) };
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    return { warning: error.message };
  }
}
