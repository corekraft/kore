import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { exampleSql, loadExample, writeExample } from "./example.js";
import { lanesProofCommand } from "./up.js";

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  withEnvironmentLock: async <T>(_root: string, _name: string, operation: () => Promise<T>) => operation(),
}));

beforeEach(() => vi.spyOn(process.stdout, "write").mockImplementation(() => true));
afterEach(() => vi.restoreAllMocks());

const gitCommit = (command: string) => (command === "git" ? "3f9a1c2d\n" : "");
const jarHashes = `${"a".repeat(64)}  /app/app.jar\n${"a".repeat(64)}  /built/app.jar\n`;

function runnerOf(failing?: string, dirty = "") {
  const calls: string[] = [];
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    const line = [command, ...args].join(" ");
    calls.push(line);
    if (failing !== undefined && line.includes(failing)) {
      throw new Error(`${line} failed`);
    }
    if (args.includes("sha256sum")) {
      return { stdout: jarHashes, stderr: "", code: 0 };
    }
    const stdout = args.includes("--porcelain") ? dirty : gitCommit(command);
    return { stdout, stderr: "", code: 0 };
  });
  return { runner: { run } as unknown as Runner, calls };
}

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const changeKindsFile = fileURLToPath(
  new URL(
    "../../../../apps/lanes/src/main/kotlin/dev/kore/lanes/wayfinder/ChangeKinds.kt",
    import.meta.url,
  ),
);
const exampleFile = fileURLToPath(
  new URL("./example-changes.json", import.meta.url),
);

interface ExampleChange {
  kind: string;
  body: Record<string, unknown>;
  caller: string;
}

function knownKinds(): Map<string, string[]> {
  const source = readFileSync(changeKindsFile, "utf8");
  return new Map(
    [...source.matchAll(/"([a-z-]+)" to listOf\(([^)]*)\)/g)].map(
      ([, kind = "", fields = ""]) => [
        kind,
        [...fields.matchAll(/"(\w+)"/g)].map(([, field = ""]) => field),
      ],
    ),
  );
}

function exampleChanges(): ExampleChange[] {
  return JSON.parse(readFileSync(exampleFile, "utf8")) as ExampleChange[];
}

test("each example change is a kind that the code knows, and carries each field that kind needs", () => {
  const known = knownKinds();
  const problems = exampleChanges().flatMap((change) => {
    const fields = known.get(change.kind);
    if (fields === undefined) {
      return [`${change.kind} is not a change kind that ChangeKinds defines`];
    }
    return fields
      .filter((field) => change.body[field] === undefined)
      .map((field) => `the ${change.kind} change has no ${field}`);
  });
  expect(problems).toEqual([]);
});

test("the example is one goal, one lane, five slices with files and two blockers", () => {
  const counts = new Map<string, number>();
  for (const { kind } of exampleChanges()) {
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  expect(Object.fromEntries(counts)).toEqual({
    "goal-created": 1,
    "lane-opened": 1,
    "slice-accepted": 5,
    "blocker-added": 2,
  });
});

test("the example writes its changes as versions 1 to 9, in the order of the file, in one transaction", async () => {
  const sql = exampleSql(await loadExample(repositoryRoot), "2027-01-02T10:00:00Z");
  expect(sql.startsWith("BEGIN;\n")).toBe(true);
  expect(sql.trimEnd().endsWith("COMMIT;")).toBe(true);
  const rows = [...sql.matchAll(/^\((\d+), '([^']+)'/gm)].map(([, version = "", kind = ""]) => [Number(version), kind]);
  expect(rows).toEqual(exampleChanges().map(({ kind }, index) => [index + 1, kind]));
});

test("an apostrophe in a value is doubled, so the statement stores the value whole", () => {
  const sql = exampleSql([{ kind: "goal-created", body: { title: "Don't stop" } }], "2027-01-02T10:00:00Z");
  expect(sql).toContain(`'{"title":"Don''t stop"}'::jsonb`);
});

test("writeExample runs psql with the changes as one statement, and runs nothing without changes", async () => {
  const run = vi.fn(async (_args: string[]) => undefined);
  await writeExample(run, undefined, "2027-01-02T10:00:00Z");
  expect(run).not.toHaveBeenCalled();
  await writeExample(run, [{ kind: "goal-created", body: {} }], "2027-01-02T10:00:00Z");
  const args = run.mock.calls[0]?.[0] ?? [];
  expect(args.slice(0, 4)).toEqual(["exec", "-T", "db", "psql"]);
  expect(args.at(-1)).toContain("INSERT INTO wayfinder_changes");
});

const withExample = new Map([["example", true]]);
const command = (runner: Runner, flags = new Map<string, string | boolean>()) =>
  lanesProofCommand({ action: "up", repository: { root: repositoryRoot }, runner, parsed: { positional: [], flags } });

test("kore lanes-proof up --example writes the example after the migration and before Lanes starts", async () => {
  const { runner, calls } = runnerOf();
  await command(runner, withExample);
  const at = (text: string) => calls.findIndex((line) => line.includes(text));
  expect(at("exec -T db psql")).toBeGreaterThan(at("run --rm migrate"));
  expect(at("exec -T db psql")).toBeLessThan(at("up -d --wait lanes"));
});

test("kore lanes-proof up without --example writes no example", async () => {
  const { runner, calls } = runnerOf();
  await command(runner);
  expect(calls.some((line) => line.includes("psql"))).toBe(false);
});

test("kore lanes-proof up --example names the flag in each rerun command it prints", async () => {
  await expect(command(runnerOf("psql").runner, withExample)).rejects.toThrow(
    "then run `kore lanes-proof up --example` again",
  );
  await expect(command(runnerOf(undefined, " M a.ts").runner, withExample)).rejects.toThrow(
    "Commit them, then run `kore lanes-proof up --example` again.",
  );
});

test("loadExample names the file that is missing, and the command that runs again", async () => {
  await expect(loadExample("/no/such/checkout")).rejects.toThrow(
    "The example file is missing at /no/such/checkout/tools/kore/src/lanes-proof/example-changes.json. Restore it from the checkout, then run `kore lanes-proof up --example` again.",
  );
});
