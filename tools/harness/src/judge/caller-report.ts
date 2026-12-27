import { resolve } from "node:path";
import {
  DEFAULT_LEDGER,
  Ledger,
  isName,
  type RoleCheckAct,
} from "../ledger/index.js";
import type { CliDeps } from "../runtime/index.js";
import { fileCodeOf, type Finding } from "./caller-sessions.js";

type Deps = Pick<CliDeps, "fs" | "clock" | "ids" | "stderr">;

const PREFIX = "judge-role-check reports only:";

const oneLine = (text: string) => `${text.replaceAll(/\s+/g, " ")}\n`;

const WRITABLE_FIX =
  "Make that file writable by this user, then rerun the command.";
const RECORD_FIX =
  "Correct the record as the message above says, then rerun the command.";
const UNEXPECTED_FIX =
  "Report the message above to the one who started this session.";

class RecordRefused extends Error {}

function unwritten(path: string, error: unknown): string {
  const head = `${PREFIX} the report could not be written to ${path}: ${(error as Error).message}.`;
  if (error instanceof RecordRefused) {
    return `${head} ${RECORD_FIX}`;
  }
  return `${head} ${fileCodeOf(error) === undefined ? UNEXPECTED_FIX : WRITABLE_FIX}`;
}

function lineOf(act: RoleCheckAct, { role, fault }: Finding): string {
  if (fault !== undefined) {
    const detail = fault.detail === undefined ? "" : ` ${fault.detail}`;
    const fix = fault.fix === undefined ? "" : ` ${fault.fix}`;
    return `${PREFIX} ${act}: would refuse: yes: ${fault.cause}${detail}${fix}`;
  }
  const found =
    role === undefined
      ? "no claude process is above this command"
      : `role ${role}`;
  return `${PREFIX} ${act}: would refuse: no, ${found}.`;
}

export async function report(
  deps: Deps,
  main: string,
  act: RoleCheckAct,
  finding: Finding,
): Promise<void> {
  deps.stderr(oneLine(lineOf(act, finding)));
  const path = resolve(main, DEFAULT_LEDGER);
  const { role, fault, note } = finding;
  const cause = fault?.code ?? note;
  try {
    const ledger = new Ledger(deps.fs, deps.clock, deps.ids, path);
    const written = await ledger.record({
      source: "terminal",
      kind: "judge.role-check",
      occurredAt: deps.clock.now().toISOString(),
      act,
      wouldRefuse: fault !== undefined,
      ...(cause === undefined ? {} : { cause }),
      ...(isName(role) ? { roleFound: role } : {}),
    });
    if (!written.ok) {
      throw new RecordRefused(written.message);
    }
  } catch (error) {
    deps.stderr(oneLine(unwritten(path, error)));
  }
}
