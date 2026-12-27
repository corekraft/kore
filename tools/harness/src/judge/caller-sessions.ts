import { basename } from "node:path";
import type { RoleCheckCause } from "../ledger/index.js";
import type {
  ProcessEntry,
  ProcessTable,
  StartValues,
} from "../runtime/index.js";
import { NAME_VARIABLE, ROLE_VARIABLE } from "../sender/index.js";

export interface Fault {
  code: RoleCheckCause;
  cause: string;
  detail?: string;
  fix?: string;
}

export interface Finding {
  role?: string;
  fault?: Fault;
  note?: RoleCheckCause;
}

const REREAD =
  "Rerun the command. If it fails again, run it on the Linux host.";

const CLAUDE = "claude";

function isClaude({ name, program }: ProcessEntry): boolean {
  const file = basename(program?.replace(/ \(deleted\)$/, "") ?? "");
  return name === CLAUDE || file === CLAUDE;
}

async function walk(
  table: ProcessTable,
): Promise<(StartValues | undefined)[] | undefined> {
  const own = await table.entry(table.pid);
  if (own === undefined) {
    return undefined;
  }
  const starts: (StartValues | undefined)[] = [];
  const seen = new Set<number>();
  let pid = own.parent;
  while (pid !== 0) {
    const entry = seen.has(pid) ? undefined : await table.entry(pid);
    if (entry === undefined) {
      return undefined;
    }
    seen.add(pid);
    if (isClaude(entry)) {
      starts.push(await table.startValues(pid, [ROLE_VARIABLE, NAME_VARIABLE]));
    }
    pid = entry.parent;
  }
  return starts;
}

const UNREAD: Fault = {
  code: "processes-unreadable",
  cause: "the processes above this command cannot be read.",
  fix: REREAD,
};

export function fileCodeOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }
  const { code, cause } = error as { code?: unknown; cause?: unknown };
  if (typeof code === "string") {
    return code;
  }
  return fileCodeOf(cause);
}

export async function claudeStartsAbove(
  table: ProcessTable | undefined,
): Promise<(StartValues | undefined)[] | Fault> {
  try {
    return (table === undefined ? undefined : await walk(table)) ?? UNREAD;
  } catch (error) {
    if (fileCodeOf(error) === undefined) {
      throw error;
    }
    return { ...UNREAD, detail: (error as Error).message };
  }
}

export interface Session {
  role: string;
  name: string;
}

function sessionOf(start: StartValues | undefined): Session | Fault {
  if (start === undefined) {
    return {
      code: "start-unreadable",
      cause:
        "the start environment of a claude process above this command cannot be read.",
      fix: REREAD,
    };
  }
  const role = start.get(ROLE_VARIABLE);
  if (!role) {
    return {
      code: "no-role",
      cause: `a claude process above this command has no ${ROLE_VARIABLE}.`,
    };
  }
  const name = start.get(NAME_VARIABLE);
  return name
    ? { role, name }
    : {
        code: "no-name",
        cause: `a claude process above this command has no ${NAME_VARIABLE}.`,
      };
}

export function sessionAbove(
  starts: (StartValues | undefined)[],
): Session | Fault {
  const sessions: Session[] = [];
  for (const session of starts.map(sessionOf)) {
    if ("cause" in session) {
      return session;
    }
    sessions.push(session);
  }
  const [first, ...others] = sessions as [Session, ...Session[]];
  return others.some((s) => s.role !== first.role || s.name !== first.name)
    ? {
        code: "sessions-differ",
        cause:
          "the claude processes above this command differ in role or name.",
      }
    : first;
}
