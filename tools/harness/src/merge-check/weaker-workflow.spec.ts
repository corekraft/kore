import { describe, expect, it } from "vitest";
import { WeakerCheck, type Side, type WeakerPorts } from "./weaker.js";

type Files = Record<string, string>;

const CHECK = ".github/workflows/check.yml";

const step = (text: string): string => `      - run: echo ${text}`;
const USES = "      - uses: actions/checkout@v4";
const workflow = (lines: string[]): string =>
  [
    "permissions:",
    "  contents: read",
    "jobs:",
    "  fast:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    ...lines,
    "",
  ].join("\n");

const MAIN_CHECK = workflow([step("fast")]);
const withJobLine = (line: string): string =>
  MAIN_CHECK.replace(
    "    runs-on: ubuntu-latest",
    `    runs-on: ubuntu-latest\n${line}`,
  );

const judge = (main?: string, head?: string) => {
  const files: Record<Side, Files> = {
    main: main === undefined ? {} : { [CHECK]: main },
    head: head === undefined ? {} : { [CHECK]: head },
  };
  const ports: WeakerPorts = {
    paths: async () => [
      ...new Set([...Object.keys(files.main), ...Object.keys(files.head)]),
    ],
    read: async (side: Side, path: string) => files[side][path],
  };
  return new WeakerCheck(ports).run();
};

const kindsOf = async (main?: string, head?: string) =>
  (await judge(main, head)).findings.map((item) => item.kind);

const says = async (main?: string, head?: string) =>
  (await judge(main, head)).findings.map((item) => item.reason).join("\n");

describe("a weaker workflow waits for the owner", () => {
  it("waits when a job is removed, and names the job", async () => {
    const main = MAIN_CHECK.replace(
      "  fast:",
      "  slow:\n    runs-on: ubuntu-latest\n    steps: []\n  fast:",
    );
    expect(await says(main, MAIN_CHECK)).toContain("job slow is removed");
  });

  it.each([
    [
      "a job passes on its own failure",
      withJobLine("    continue-on-error: true"),
    ],
    [
      "a step gains an if condition",
      workflow(["      - if: false", "        run: echo fast"]),
    ],
  ])("waits when %s", async (_, head) => {
    expect(await kindsOf(MAIN_CHECK, head)).toEqual(["weaker-rule"]);
  });

  it("waits on a workflow file that main has and the head removes", async () => {
    expect(await says(MAIN_CHECK, undefined)).toContain(
      "workflow file is removed",
    );
  });

  it.each([
    ["removes a step", ["fast", "check"], ["fast"]],
    ["reorders its steps", ["a", "b"], ["b", "a"]],
    ["removes one of two identical steps", ["a", "a"], ["a"]],
    ["inserts a step before its steps", ["a", "b"], ["check", "a", "b"]],
    ["inserts a step between its steps", ["a", "b"], ["a", "check", "b"]],
  ])("waits when a job %s", async (_, before, after) => {
    const head = workflow(after.map(step));
    expect(await says(workflow(before.map(step)), head)).toContain(
      "a step of job fast",
    );
  });

  it("passes a step added after main's steps when it has no uses:", async () => {
    const head = workflow([step("fast"), step("done")]);
    expect((await judge(MAIN_CHECK, head)).verdict).toBe("passes");
  });

  it.each([
    ["after its steps", workflow([step("fast"), USES])],
    [
      "in a new job",
      `${MAIN_CHECK}  lint:\n    runs-on: ubuntu-latest\n    steps:\n${USES}\n`,
    ],
  ])("waits when a step with uses: is added %s", async (_, head) => {
    expect(await kindsOf(MAIN_CHECK, head)).toEqual(["weaker-rule"]);
  });

  it("waits when a new workflow file has a step with uses:", async () => {
    expect(await kindsOf(undefined, workflow([step("fast"), USES]))).toEqual([
      "weaker-rule",
    ]);
  });

  it.each([
    [
      "a job gains an if condition",
      withJobLine("    if: false"),
      "job fast changes if",
    ],
    [
      "the workflow adds an env block",
      `env:\n  MODE: fast\n${MAIN_CHECK}`,
      "the workflow changes env",
    ],
  ])("waits when %s", async (_, head, expected) => {
    expect(await says(MAIN_CHECK, head)).toContain(expected);
  });
});

describe("a workflow the check cannot read waits for the owner", () => {
  it.each([
    ["main does not parse", "jobs: [", MAIN_CHECK, "on main"],
    ["head does not parse", MAIN_CHECK, "jobs: [", "Fix the file"],
  ])("waits when %s, and names the side", async (_, main, head, expected) => {
    expect(await says(main, head)).toContain(expected);
  });
});
