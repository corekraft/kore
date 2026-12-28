import { expect } from "vitest";
import { Ledger } from "../ledger/index.js";
import type { CliDeps, ProcessTable } from "../runtime/index.js";
import { overlay, testHarness } from "../testing/index.js";
import { requireJudge, type JudgeAct } from "./caller.js";
import { JudgeError } from "./errors.js";

export const ACTS: JudgeAct[] = ["merge", "approve", "send back"];
export const OVERLAY = "/repo/infra/environments/local/environment.yaml";
export const LEDGER = "/repo/.kore/state/ledger.jsonl";
export const JUDGE_START =
  "The product lead starts a judge with `harness session spawn --role judge --name <name> --pr <n> --brief-file <file>`. If you are another session, report to your lead.";
export const LEAD_START =
  "Run it in the product-lead session. If you are another session, report to your lead.";

export const emfile = () =>
  new Error("Reading /proc/102/environ failed: EMFILE.", {
    cause: Object.assign(new Error("EMFILE"), { code: "EMFILE" }),
  });

interface Fake {
  name: string;
  program?: string;
  values?: Map<string, string>;
}

export const shell: Fake = { name: "bash", program: "/usr/bin/bash" };

export function claude(role?: string, name?: string): Fake {
  const values = new Map<string, string>();
  if (role !== undefined) {
    values.set("KORE_ROLE", role);
  }
  if (name !== undefined) {
    values.set("KORE_AGENT", name);
  }
  return { name: "claude", program: "/opt/claude/claude", values };
}

export const judge = claude("judge", "judge-a");
export const writer = claude("writer", "writer-a");
export const lead = claude("product-lead", "lead-a");
export const LEAD_LAUNCH: [string, string][] = [["lead-a", "product-lead"]];

export function table(...above: (Fake | undefined)[]): ProcessTable {
  const all: (Fake | undefined)[] = [{ name: "node" }, ...above];
  return {
    pid: 100,
    entry: (pid) => {
      const found = all[pid - 100];
      const parent = pid - 99 < all.length ? pid + 1 : 0;
      return Promise.resolve(
        found && { parent, name: found.name, program: found.program },
      );
    },
    startValues: (pid) => Promise.resolve(all[pid - 100]?.values),
  };
}

export interface Setup {
  processes?: ProcessTable | undefined;
  on?: boolean;
  launches?: [name: string, role: string][];
  files?: Record<string, string>;
  env?: Record<string, string>;
  bundle?: string;
  cwd?: string;
}

export async function depsOf(setup: Setup = {}): Promise<CliDeps> {
  const { on = true, launches = [["judge-a", "judge"]] } = setup;
  const { deps } = testHarness({
    env: setup.env ?? {},
    files: {
      "/repo/.git/HEAD": "ref: refs/heads/main\n",
      [OVERLAY]: overlay({ "judge-role-check": on }),
      ...setup.files,
    },
  });
  const ledger = new Ledger(deps.fs, deps.clock, deps.ids, LEDGER);
  for (const [agent, role] of launches) {
    await ledger.record({
      source: "terminal",
      kind: "session.launch",
      occurredAt: deps.clock.now().toISOString(),
      pane: "p1",
      agent,
      role,
      tier: "claude-sonnet-5-6",
    });
  }
  return {
    ...deps,
    cwd: setup.cwd ?? deps.cwd,
    bundleUrl: setup.bundle ?? "file:///repo/skills/bin/harness.mjs",
    ...("processes" in setup
      ? { processes: setup.processes }
      : { processes: table(shell, judge) }),
  } as CliDeps;
}

export async function reportsOf(deps: CliDeps) {
  const ledger = new Ledger(deps.fs, deps.clock, deps.ids, LEDGER);
  const { events } = await ledger.list({ kind: "judge.role-check" });
  return events.map(({ act, cause, roleFound, wouldRefuse }) => ({
    act,
    cause,
    roleFound,
    wouldRefuse,
  }));
}

export async function refusal(
  setup: Setup,
  act: JudgeAct = "merge",
): Promise<string> {
  const deps = await depsOf(setup);
  const error = await requireJudge(deps, act).then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(JudgeError);
  return (error as JudgeError).message;
}
