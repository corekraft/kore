// Where `plan graph-check` reads its issues from: a feature on GitHub (its parent and sub-issues, with
// every issue they are blocked by), every open issue (--all), or a draft file (--from). Reads only.
import { resolve } from "node:path";
import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import { CommandError, type CommandContext } from "../runtime/index.js";
import { draftIssues } from "./plan-graph-check-draft.js";
import { QueueError } from "./queue-error.js";
import { repoName } from "./queue-gh.js";

/** Where the graph comes from: a feature's parent issue on GitHub, a draft file, or every open issue. */
export type Source =
  | { readonly kind: "feature"; readonly parent: number }
  | { readonly kind: "draft"; readonly file: string }
  | { readonly kind: "open" };

export function sourceOf({ operand, options }: CommandContext): Source {
  // A dotted read, not options["from"]: the bundle's import scan reads a quoted `from` as a module specifier.
  const from = options.from;
  if (from !== undefined && typeof from !== "string") {
    throw new CommandError(
      "--from needs the path of a draft graph file, such as `harness plan graph-check --from draft.json`.",
    );
  }
  if (options.all === true) {
    if (from !== undefined) {
      throw new CommandError(
        "Give --all or --from <file>, not both. --all reads every open issue, so leave out the draft.",
      );
    }
    if (operand !== undefined) {
      throw new CommandError(
        "Give --all or a feature, not both. --all reads every open issue, so leave out the feature number.",
      );
    }
    return { kind: "open" };
  }
  if (from !== undefined) {
    if (operand !== undefined) {
      throw new CommandError(
        "Give a feature or --from <file>, not both. A draft is checked on its own, so leave out the feature number.",
      );
    }
    return { kind: "draft", file: from };
  }
  if (operand === undefined || !/^\d+$/.test(operand) || Number(operand) < 1) {
    throw new CommandError(
      "Missing or invalid feature. Give the parent issue number, such as `harness plan graph-check 2154`, `harness plan graph-check --from <file>` for a draft, or `harness plan graph-check --all` for the whole open graph.",
    );
  }
  return { kind: "feature", parent: Number(operand) };
}

/** The issues the graph reads for a source; a read the graph cannot use is named with its fix. */
export async function issuesOf(
  context: CommandContext,
  source: Source,
): Promise<IssueInput[]> {
  const { deps } = context;
  if (source.kind === "draft") {
    const path = resolve(deps.cwd, source.file);
    let text: string;
    try {
      text = await deps.fs.readFile(path);
    } catch (error) {
      throw new CommandError(
        `Cannot read the draft graph ${path} (${error instanceof Error ? error.message : "unreadable"}). Check the path, then rerun.`,
      );
    }
    return draftIssues(text);
  }
  try {
    const repo = await repoName(context, await deps.root());
    return await readGraphIssues(
      deps.runner,
      repo,
      source.kind === "open"
        ? { kind: "open" }
        : { kind: "feature", parent: source.parent },
    );
  } catch (error) {
    if (error instanceof GraphReadError || error instanceof QueueError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
}
