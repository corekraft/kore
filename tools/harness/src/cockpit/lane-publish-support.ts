import { vi } from "vitest";
import { checkedLaneRecordOf, type LaneReadInput } from "./lane-publish.js";

export const NOW = "2026-03-04T10:00:00.000Z";
export const STATE = "/lanes/undercurrent-lead.state";
export const HANDOFF = "/lanes/handoff/undercurrent-lead.md";
export const STALE = "/lanes/undercurrent-lead.handoff.md";

export const section = (...lines: string[]) =>
  ["## Cockpit", "Goal: An invented goal", ...lines].join("\n");

export const PULL = {
  number: 11,
  title: "feat: invented change",
  url: "https://github.com/corekraft/kore/pull/11",
  headRefName: "writer-one",
  isCrossRepository: false,
  commits: { nodes: [] },
};

const TERMINALS = [
  { id: "t1", name: "undercurrent-lead", state: "live" as const },
  {
    id: "t2",
    name: "writer-one",
    parent: "t1",
    state: "live" as const,
  },
  { id: "t3", name: "far", state: "live" as const },
].map((each) => ({ ...each, labels: {}, cwd: "/" }));

const ownerCheck = await vi.importActual<{
  OWNER_NAMES: string[];
  run: (
    args: string[],
    read: (file: string) => string,
  ) => { code: number; lines: string[] };
}>("../../../../apps/undercurrent/schema/check-factory-redaction.mjs");
export const OWNER = ownerCheck.OWNER_NAMES.at(-1)!;
export const TOKEN = ["gh", "p_", "0".repeat(16)].join("");

export interface Fake {
  title?: string;
  files?: Record<string, string | undefined>;
  handoff?: string;
  redaction?: string;
  schema?: string;
  graphqlCode?: number;
  terminalError?: { message: string; hint?: string };
  getError?: "not-found" | "unavailable";
  silent?: "api" | "check-cli.mjs" | "check-factory-redaction.mjs";
}

export const refusal = (line: string) => ({ ok: false, stderr: [`${line}\n`] });

function filesOf(fake: Fake): Map<string, string> {
  return new Map(
    Object.entries({
      [STATE]: "",
      [STALE]: "## Cockpit\nGoal: stale\nNow: stale",
      [HANDOFF]: fake.handoff ?? section("Now: An invented step"),
      ...fake.files,
    }).filter((each): each is [string, string] => each[1] !== undefined),
  );
}

function fakeFs(files: Map<string, string>): LaneReadInput["fs"] {
  return {
    readFile: async (path) => files.get(path)!,
    writeFile: async (path, content) => void files.set(path, content),
    remove: async (path) => void files.delete(path),
    exists: async (path) => files.has(path),
    mtimeMs: async (path) =>
      Date.parse(path === STATE ? "2026-03-04T09:59:00Z" : "2026-03-01Z"),
  };
}

const answer = (stderr?: string) => ({
  code: stderr === undefined ? 0 : 1,
  stdout: "",
  stderr: stderr ?? "",
});

function pullAnswer(fake: Fake) {
  const title = fake.title ?? PULL.title;
  const open = { nodes: [{ ...PULL, title }] };
  const data = { repository: { open, merged: { nodes: [] } } };
  return {
    code: fake.graphqlCode ?? 0,
    stdout: JSON.stringify({ data }),
    stderr: "API rate limit exceeded\n",
  };
}

function scriptAnswer(
  fake: Fake,
  files: Map<string, string>,
  args: readonly string[],
) {
  const script = args[0]!;
  if (
    script.endsWith("check-factory-redaction.mjs") &&
    fake.redaction === undefined
  ) {
    const { code, lines } = ownerCheck.run(args.slice(1), (file) =>
      files.get(file)!,
    );
    return { code, stdout: "", stderr: `${lines.join("\n")}\n` };
  }
  return answer(
    script.endsWith("check-cli.mjs") ? fake.schema : fake.redaction,
  );
}

function fakeRunner(
  fake: Fake,
  files: Map<string, string>,
  checked: string[],
  limits: (number | undefined)[],
): LaneReadInput["runner"] {
  return {
    run: async (_command, args, options) => {
      limits.push(options?.timeoutMs);
      const asked = args[0] === "api" ? "api" : args[0]!.split("/").at(-1);
      if (fake.silent === asked) {
        return { code: 124, stdout: "", stderr: "timed out" };
      }
      if (args[0] === "api") {
        return pullAnswer(fake);
      }
      checked.push(args.at(-1)!);
      return scriptAnswer(fake, files, args);
    },
  };
}

function fakeTerminals(fake: Fake): LaneReadInput["terminals"] {
  return {
    list: async () =>
      fake.terminalError === undefined
        ? TERMINALS
        : { error: { kind: "unavailable", ...fake.terminalError } },
    get: async (id) =>
      fake.getError === undefined
        ? { ...TERMINALS[0]!, id, name: "far", createdMs: Date.parse(NOW) }
        : { error: { kind: fake.getError, message: "no answer" } },
  };
}

export function reading(fake: Fake = {}) {
  const files = filesOf(fake);
  const checked: string[] = [];
  const limits: (number | undefined)[] = [];
  const input: LaneReadInput = {
    fs: fakeFs(files),
    runner: fakeRunner(fake, files, checked, limits),
    clock: { now: () => new Date(NOW) },
    terminals: fakeTerminals(fake),
    sessionOf: async () => ({ role: "writer", terminal: "t2", createdAt: NOW }),
    root: "/repo",
    lanesDir: "/lanes",
  };
  return { run: () => checkedLaneRecordOf(input), files, checked, limits };
}
