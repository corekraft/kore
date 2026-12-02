import type { CommandContext, FileSystem } from "../runtime/index.js";
import { launchOf } from "./spawn-launch.js";
import { sessionNameError } from "./names.js";
import { USAGE_ERROR } from "./output.js";
import { launchStage, tierInputError, type TierOrigin } from "./tier-source.js";
import { parseTimeout } from "./wait.js";

const REQUIRED = ["role", "name"] as const;

const TIER = ["model", "effort"] as const;

const IDEA_ROLES: readonly string[] = ["writer", "judge", "principles-review"];

const REASON = /^[^\p{Cc}]{1,100}$/u;

export type Values = Record<
  (typeof REQUIRED)[number] | "brief" | (typeof TIER)[number],
  string
>;
export type Requested =
  | {
      values: Values;
      timeoutMs: number;
      idea?: string;
      tier: TierOrigin;
      stage?: string;
      unstamped?: { reason?: string };
    }
  | { error: string; code: number };

type Refusal = { error: string; code: number };

function worktreeError(
  role: string,
  options: Record<string, string | boolean | undefined>,
): string | undefined {
  if (options.branch !== undefined && options.worktree !== true) {
    return "--branch only applies with --worktree.";
  }
  return role === "writer" && options.worktree !== true
    ? "A writer needs its own worktree so concurrent writers cannot collide. Add --worktree."
    : undefined;
}

function ideaOf(
  given: string | boolean | undefined,
): string | { error: string } | undefined {
  if (given === undefined) {
    return undefined;
  }
  const n = typeof given === "string" ? /^#?([1-9]\d{0,8})$/.exec(given) : null;
  return n?.[1] === undefined
    ? {
        error: `Invalid --idea "${String(given)}". Use an issue number such as 338 or #338.`,
      }
    : `#${n[1]}`;
}

function noIdeaError(options: CommandContext["options"]): string | undefined {
  const reason = options["no-idea"];
  if (reason === undefined) {
    return undefined;
  }
  if (options.idea !== undefined) {
    return "Use either --idea or --no-idea, not both.";
  }
  return typeof reason === "string" && REASON.test(reason)
    ? undefined
    : "Invalid --no-idea. Use 1 to 100 characters with no control characters.";
}

function inputError(
  given: { role: string },
  options: CommandContext["options"],
): string | undefined {
  const idea = ideaOf(options.idea);
  return (
    worktreeError(given.role, options) ??
    (typeof idea === "object" ? idea.error : undefined) ??
    noIdeaError(options) ??
    tierInputError(options)
  );
}

function unstampedOf(
  role: string,
  options: CommandContext["options"],
  idea: string | undefined,
): { reason?: string } | undefined {
  if (idea !== undefined) {
    return undefined;
  }
  const reason = options["no-idea"];
  if (typeof reason === "string") {
    return { reason };
  }
  return IDEA_ROLES.includes(role) ? {} : undefined;
}

async function readBriefFile(
  fs: Pick<FileSystem, "readFile">,
  path: string,
): Promise<{ brief: string } | Refusal> {
  let brief: string;
  try {
    brief = await fs.readFile(path);
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    return {
      error: `Cannot read --brief-file ${path}: ${cause}. Write the brief to that path, then rerun.`,
      code: USAGE_ERROR,
    };
  }
  return brief === ""
    ? {
        error: `--brief-file ${path} is empty. Write the brief into it, then rerun.`,
        code: USAGE_ERROR,
      }
    : { brief };
}

async function briefOf(
  fs: Pick<FileSystem, "readFile">,
  options: CommandContext["options"],
): Promise<{ brief: string } | Refusal> {
  const usage = (error: string): Refusal => ({ error, code: USAGE_ERROR });
  const { brief, "brief-file": file } = options;
  if (brief !== undefined && file !== undefined) {
    return usage("Use either --brief or --brief-file, not both.");
  }
  if (file !== undefined) {
    return typeof file === "string"
      ? readBriefFile(fs, file)
      : usage("--brief-file needs the path of the file that holds the brief.");
  }
  return typeof brief === "string"
    ? { brief }
    : usage("Missing --brief or --brief-file.");
}

export async function checkRequest({
  deps,
  options,
}: CommandContext): Promise<Requested> {
  const usage = (error: string): Refusal => ({ error, code: USAGE_ERROR });
  const missing = REQUIRED.find((flag) => typeof options[flag] !== "string");
  if (missing !== undefined) {
    return usage(`Missing --${missing}.`);
  }
  const given = options as Omit<Values, "model" | "effort" | "brief">;
  const nameError = sessionNameError(given.name);
  if (nameError !== undefined) {
    return usage(nameError);
  }
  const wrongInput = inputError(given, options);
  if (wrongInput !== undefined) {
    return usage(wrongInput);
  }
  const briefInput = await briefOf(deps.fs, options);
  if ("error" in briefInput) {
    return briefInput;
  }
  const timeoutMs = parseTimeout(options.timeout);
  if (typeof timeoutMs !== "number") {
    return usage(timeoutMs.error);
  }
  const launch = await launchOf(deps, given.role, options);
  if ("error" in launch) {
    return usage(launch.error);
  }
  const idea = ideaOf(options.idea) as string | undefined;
  const stage = launchStage(
    given.role,
    typeof options.pr === "string" ? options.pr : undefined,
  );
  const unstamped = unstampedOf(given.role, options, idea);
  return {
    values: {
      ...given,
      brief: briefInput.brief,
      model: launch.model,
      effort: launch.effort,
    },
    tier: launch.origin,
    timeoutMs,
    ...(idea === undefined ? {} : { idea }),
    ...(stage === undefined ? {} : { stage }),
    ...(unstamped === undefined ? {} : { unstamped }),
  };
}
