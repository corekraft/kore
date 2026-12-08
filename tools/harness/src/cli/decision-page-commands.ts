import { resolve } from "node:path";
import {
  PageError,
  parsePage,
  publishPage,
  renderPage,
  type PublishResult,
} from "../decision/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import * as help from "./decision-page-help.js";
import { pagePorts } from "./decision-page-ports.js";
import { bodyEditedAt } from "./decision-page-state.js";

const FAILED = 1;
const USAGE = 2;
const FORM =
  "harness decision page (check | render | publish) <issue> <file.json> [--out <file.html>]";
const WHOLE_NUMBER = /^[1-9]\d*$/;
const PATH_FAILURES = new Set([
  "ENOENT",
  "EACCES",
  "EPERM",
  "EISDIR",
  "ENOTDIR",
]);

function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

function say(context: CommandContext, plain: string, data: object): number {
  context.deps.stdout(
    context.json ? `${JSON.stringify(data)}\n` : `${plain}\n`,
  );
  return 0;
}

function summary(issue: string, result: PublishResult): string {
  switch (result.state) {
    case "published":
      return `Published the decision page for #${issue}: ${result.pageUrl} (commit ${result.commitSha}), commented ${result.commentUrl}`;
    case "commented":
      return `The decision page for #${issue} was already on owner-pages; posted its link: ${result.commentUrl}`;
    default:
      return `The decision page for #${issue} is unchanged and already linked on the issue: nothing written.`;
  }
}

function usage(context: CommandContext): string | undefined {
  const { operand, more = [], options } = context;
  const [issue = "", file = ""] = more;
  const out = typeof options["out"] === "string" ? options["out"].trim() : "";
  if (operand !== "check" && operand !== "render" && operand !== "publish") {
    return `decision page takes one action, check, render or publish: run \`${FORM}\`.`;
  }
  if (!WHOLE_NUMBER.test(issue)) {
    return `Missing or malformed <issue>; give the issue number alone, such as 3459. Run \`${FORM}\`.`;
  }
  if (file === "") {
    return `Missing <file.json>; give the path to the page's JSON file. Run \`${FORM}\`.`;
  }
  if (operand === "render" && out === "") {
    return `render needs --out <file.html>, the file to write. Run \`${FORM}\`.`;
  }
  if (operand !== "render" && options["out"] !== undefined) {
    return `--out belongs to render only; check and publish write no local file. Run \`${FORM}\`.`;
  }
  return undefined;
}

function pathFailure(error: unknown): string {
  if (
    error instanceof Error &&
    "code" in error &&
    PATH_FAILURES.has(String(error.code))
  ) {
    return error.message;
  }
  throw error;
}

async function readPage(
  { deps }: CommandContext,
  file: string,
): Promise<string> {
  try {
    return await deps.fs.readFile(resolve(deps.cwd, file));
  } catch (error) {
    throw new PageError(
      `Cannot read the page file ${file}: ${pathFailure(error)}. Give the path to a JSON file that exists.`,
    );
  }
}

async function writePage(
  { deps }: CommandContext,
  out: string,
  html: string,
): Promise<void> {
  try {
    await deps.fs.writeFile(resolve(deps.cwd, out), html);
  } catch (error) {
    throw new PageError(
      `Cannot write the page to ${out}: ${pathFailure(error)}. Give a path in a directory that exists and can be written.`,
    );
  }
}

async function act(
  context: CommandContext,
  action: string,
  issue: string,
  file: string,
): Promise<number> {
  const { deps, options } = context;
  const content = parsePage(await readPage(context, file));
  const html = renderPage(content, issue);
  if (action === "check") {
    return say(context, `Decision page for #${issue} is valid: ${file}`, {
      ok: true,
      issue,
      file,
    });
  }
  if (action === "render") {
    const out = String(options["out"]).trim();
    await writePage(context, out, html);
    return say(context, `Rendered the decision page for #${issue}: ${out}`, {
      ok: true,
      issue,
      file,
      out,
    });
  }
  const ports = pagePorts(context, await deps.root());
  const target = await ports.issue(issue);
  const edited = await bodyEditedAt(deps.runner, target.repo, Number(issue));
  if (typeof edited !== "string") {
    throw new PageError(
      `${edited.error}. Nothing was written: check gh auth status and that issue #${issue} exists, then rerun \`harness decision page publish\`.`,
    );
  }
  const result = await publishPage(ports, {
    issue,
    html: renderPage(content, issue, edited),
    research: content.research,
  });
  return say(context, summary(issue, result), result);
}

const page: Command = {
  summary:
    "check, render or publish an owner decision page (ADR 0223) from a JSON file: check validates and writes nothing, render writes the HTML locally, publish commits it to owner-pages and comments its link on the issue",
  operand: "action",
  moreOperands: ["issue", "file.json"],
  options: { out: "string" },
  help: help.pageHelp,
  async run(context) {
    const problem = usage(context);
    if (problem !== undefined) {
      return fail(context, problem, USAGE);
    }
    const [issue = "", file = ""] = context.more ?? [];
    try {
      return await act(context, context.operand ?? "", issue, file);
    } catch (error) {
      if (error instanceof PageError) {
        return fail(context, error.message, FAILED);
      }
      throw error;
    }
  },
};

export const pageCommands: Record<string, Command> = { page };
