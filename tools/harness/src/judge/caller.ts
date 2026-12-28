import { resolve } from "node:path";
import { DEFAULT_LEDGER, Ledger, type RoleCheckAct } from "../ledger/index.js";
import type { CliDeps } from "../runtime/index.js";
import { mainCheckoutOf } from "./caller-checkout.js";
import { report } from "./caller-report.js";
import {
  claudeStartsAbove,
  fileCodeOf,
  sessionAbove,
  type Fault,
  type Finding,
  type Session,
} from "./caller-sessions.js";
import { JudgeError } from "./errors.js";
import { localFlagOn } from "./self-change-flag.js";

export const JUDGE_ROLE_FLAG = "judge-role-check";

export type JudgeAct = RoleCheckAct;

const JUDGE = {
  roles: ["judge"],
  start:
    "The product lead starts a judge with `harness session spawn --role judge --name <name> --pr <n> --brief-file <file>`. If you are another session, report to your lead.",
};

const LEAD = {
  roles: ["product-lead"],
  start:
    "Run it in the product-lead session. If you are another session, report to your lead.",
};

const RULES: Readonly<Record<JudgeAct, typeof JUDGE>> = {
  merge: JUDGE,
  approve: JUDGE,
  "send back": JUDGE,
  land: LEAD,
};

const DENIED = new Set(["EACCES", "EPERM"]);

const NO_RECORD: Fault = {
  code: "no-launch-record",
  cause:
    "This session has no launch record, so its role cannot be checked. Report to the one who started this session.",
};

type Deps = Pick<
  CliDeps,
  "fs" | "clock" | "ids" | "bundleUrl" | "processes" | "cwd" | "stderr"
>;

async function unrecorded(
  deps: Deps,
  main: string,
  { role, name }: Session,
): Promise<Fault | undefined> {
  const path = resolve(main, DEFAULT_LEDGER);
  const ledger = new Ledger(deps.fs, deps.clock, deps.ids, path);
  let recorded: string | undefined;
  try {
    const { events } = await ledger.list({ kind: "session.launch" });
    recorded = events.filter((event) => event.agent === name).at(-1)?.role;
  } catch (error) {
    const code = fileCodeOf(error);
    if (code === undefined) {
      throw error;
    }
    const { message } = error as Error;
    return {
      code: "ledger-unreadable",
      cause: `the launch records cannot be read (${message}).`,
      fix: DENIED.has(code)
        ? `Give this user read access to \`${path}\`, then rerun the command.`
        : `Check that ${path} exists and is readable (${code}), then rerun.`,
    };
  }
  if (recorded === undefined) {
    return NO_RECORD;
  }
  return recorded === role
    ? undefined
    : {
        code: "record-differs",
        cause: `the newest launch record of "${name}" has the role "${recorded}", not "${role}".`,
      };
}

function withFix(act: JudgeAct, fault: Fault): Fault {
  return { ...fault, fix: fault.fix ?? RULES[act].start };
}

async function findingOf(
  deps: Deps,
  main: string,
  act: JudgeAct,
): Promise<Finding> {
  const finding = await checkOf(deps, main, act);
  return finding.fault === undefined
    ? finding
    : { ...finding, fault: withFix(act, finding.fault) };
}

async function checkOf(
  deps: Deps,
  main: string,
  act: JudgeAct,
): Promise<Finding> {
  const starts = await claudeStartsAbove(deps.processes);
  if (!Array.isArray(starts)) {
    return { fault: starts };
  }
  if (starts.length === 0) {
    return act === "send back"
      ? { note: "no-claude" }
      : {
          fault: {
            code: "no-claude",
            cause:
              "no claude process is above this command, so no session can be checked.",
          },
        };
  }
  const session = sessionAbove(starts);
  if ("cause" in session) {
    return { fault: session };
  }
  const { role } = session;
  if (!RULES[act].roles.includes(role)) {
    const cause = `a claude process above this command has the wrong role, "${role}".`;
    return { role, fault: { code: "wrong-role", cause } };
  }
  const fault = await unrecorded(deps, main, session);
  return fault === undefined ? { role } : { role, fault };
}

const CHECK_FAILED_FIX =
  "Rerun the command. If it fails again, report the message above to the one who started this session.";

function checkFailed(error: unknown): Fault {
  return {
    code: "check-failed",
    cause: `the check failed (${(error as Error).message}).`,
    fix: CHECK_FAILED_FIX,
  };
}

async function observe(deps: Deps, main: string, act: JudgeAct): Promise<void> {
  const finding = await findingOf(deps, main, act).catch(
    (error: unknown): Finding => ({ fault: checkFailed(error) }),
  );
  await report(deps, main, act, finding);
}

function refusal(act: JudgeAct, fault: Fault): string {
  const head = `Not allowed to ${act} this pull request`;
  if (fault.code === NO_RECORD.code) {
    return `${head}. ${fault.cause}`;
  }
  const { roles, start } = RULES[act];
  const detail = fault.detail === undefined ? "" : ` ${fault.detail}`;
  const next = fault.fix ?? start;
  return `${head}: ${fault.cause}${detail} Only a session with the role ${roles.join(" or ")} may. ${next}`;
}

const refuseUnexpected =
  (act: JudgeAct) =>
  (error: unknown): never => {
    if (error instanceof JudgeError) {
      throw error;
    }
    throw new JudgeError(refusal(act, checkFailed(error)));
  };

export async function requireJudge(deps: Deps, act: JudgeAct): Promise<void> {
  const main = await mainCheckoutOf(deps, act).catch(refuseUnexpected(act));
  const flagOn = await localFlagOn(deps.fs, main, JUDGE_ROLE_FLAG).catch(
    refuseUnexpected(act),
  );
  if (!flagOn) {
    await observe(deps, main, act);
    return;
  }
  const { fault } = await findingOf(deps, main, act).catch(
    (error: unknown): Finding => ({ fault: checkFailed(error) }),
  );
  if (fault !== undefined) {
    throw new JudgeError(refusal(act, fault));
  }
}
