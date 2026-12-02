import { join } from "node:path";
import { DEFAULT_LEDGER, Ledger, type TierOrigin } from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";

export interface TierRequest {
  model?: string | undefined;
  effort?: string | undefined;
  pr?: number | undefined;
  reason?: string | undefined;
}

export type { TierOrigin };

async function escalated(
  deps: CliDeps,
  pr: number,
  model: string,
): Promise<boolean> {
  try {
    const main = await mainRoot(deps);
    if (main === undefined) {
      return false;
    }
    const logged = await new Ledger(
      deps.fs,
      deps.clock,
      deps.ids,
      join(main, DEFAULT_LEDGER),
    ).list({ kind: "escalation" });
    return logged.events.some((e) => e.number === pr && e.label === model);
  } catch (error) {
    if (typeof (error as NodeJS.ErrnoException).code === "string") {
      return false;
    }
    throw error;
  }
}

export async function tierSourceOf(
  deps: CliDeps,
  { model, effort, pr, reason }: TierRequest,
): Promise<TierOrigin> {
  if (model === undefined && effort === undefined) {
    return { tierSource: "definition" };
  }
  if (
    model !== undefined &&
    pr !== undefined &&
    (await escalated(deps, pr, model))
  ) {
    return { tierSource: "escalation" };
  }
  return {
    tierSource: "override",
    ...(reason === undefined ? {} : { tierReason: reason }),
  };
}

type Options = Record<string, string | boolean | undefined>;

const REASON = /^[^\p{Cc}]{1,100}$/u;

export function tierInputError(options: Options): string | undefined {
  const { pr, reason } = options;
  if (
    pr !== undefined &&
    !(typeof pr === "string" && /^[1-9]\d{0,8}$/.test(pr))
  ) {
    return `Invalid --pr "${String(pr)}". Use a pull request number such as 612.`;
  }
  return reason === undefined ||
    (typeof reason === "string" && REASON.test(reason))
    ? undefined
    : "Invalid --reason. Use 1 to 100 characters with no control characters.";
}

export function tierOf(deps: CliDeps, options: Options): Promise<TierOrigin> {
  const text = (name: string) =>
    typeof options[name] === "string" ? options[name] : undefined;
  const pr = text("pr");
  return tierSourceOf(deps, {
    model: text("model"),
    effort: text("effort"),
    pr: pr === undefined ? undefined : Number(pr),
    reason: text("reason"),
  });
}

const ROLE_STAGE: Readonly<Record<string, string>> = {
  writer: "write",
  "principles-review": "review",
  judge: "judge",
};

export function launchStage(
  role: string,
  pr: string | undefined,
): string | undefined {
  if (role === "reader") {
    return pr === undefined ? undefined : "verify";
  }
  return Object.hasOwn(ROLE_STAGE, role) ? ROLE_STAGE[role] : undefined;
}
