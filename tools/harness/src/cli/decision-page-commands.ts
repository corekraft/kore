import { resolve } from "node:path";
import {
  checkPage,
  PageError,
  publishPage,
  type PublishResult,
} from "../decision/index.js";
import { IdeaError } from "../idea/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import * as help from "./decision-page-help.js";
import { pagePorts } from "./decision-page-ports.js";

const FAILED = 1;
const USAGE = 2;
const FORM =
  "harness decision page (check | publish) --issue <number> --file <path>";
const WHOLE_NUMBER = /^[1-9]\d*$/;

function text(options: CommandContext["options"], key: string): string {
  const value = options[key];
  return typeof value === "string" ? value.trim() : "";
}

function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

function reportCheck(
  context: CommandContext,
  issue: string,
  file: string,
  problems: readonly string[],
) {
  if (problems.length > 0) {
    const list = problems.map((problem) => `- ${problem}`).join("\n");
    return fail(
      context,
      `The page ${file} does not pass ADR 0223 for #${issue}:\n${list}\nFix each one and run check again.`,
      FAILED,
    );
  }
  context.deps.stdout(
    context.json
      ? `${JSON.stringify({ ok: true, issue, file })}\n`
      : `Decision page for #${issue} passes ADR 0223 rule 3 and loads nothing from the network: ${file}\n`,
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

function reportPublish(
  context: CommandContext,
  issue: string,
  result: PublishResult,
): number {
  context.deps.stdout(
    context.json
      ? `${JSON.stringify(result)}\n`
      : `${summary(issue, result)}\n`,
  );
  return 0;
}

async function publish(
  context: CommandContext,
  issue: string,
  html: string,
): Promise<number> {
  const result = await publishPage(
    pagePorts(context, await context.deps.root()),
    { issue, html },
  );
  return reportPublish(context, issue, result);
}

const page: Command = {
  summary:
    "check an owner decision page (ADR 0223) for network loads, missing sections and its issue link, or publish it: commit it to owner-pages, regenerate the index and comment its link on the issue",
  operand: "action",
  options: { issue: "string", file: "string" },
  help: help.pageHelp,
  async run(context) {
    const { operand, options, deps } = context;
    const issue = text(options, "issue");
    const file = text(options, "file");
    if (operand !== "check" && operand !== "publish") {
      return fail(
        context,
        `decision page takes one action, check or publish: run \`${FORM}\`.`,
        USAGE,
      );
    }
    if (!WHOLE_NUMBER.test(issue)) {
      return fail(
        context,
        `Missing or malformed --issue; give the issue number alone, such as 3459. Run \`${FORM}\`.`,
        USAGE,
      );
    }
    if (file === "") {
      return fail(
        context,
        `Missing --file; give the path to the page's HTML file. Run \`${FORM}\`.`,
        USAGE,
      );
    }
    let html: string;
    try {
      html = await deps.fs.readFile(resolve(deps.cwd, file));
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      return fail(
        context,
        `Cannot read the page at ${file}: ${why}. Give the path to an HTML file.`,
        FAILED,
      );
    }
    try {
      return operand === "check"
        ? reportCheck(context, issue, file, checkPage(html, issue))
        : await publish(context, issue, html);
    } catch (error) {
      if (error instanceof PageError || error instanceof IdeaError) {
        return fail(context, error.message, FAILED);
      }
      throw error;
    }
  },
};

export const pageCommands: Record<string, Command> = { page };
