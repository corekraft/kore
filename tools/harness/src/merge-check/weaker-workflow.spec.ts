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
const WIDE = MAIN_CHECK.replace("contents: read", "contents: write").replace(
  "    steps:",
  "    permissions:\n      contents: read\n    steps:",
);
const NO_BLOCK = MAIN_CHECK.replace("permissions:\n  contents: read\n", "");
const withJobLine = (line: string): string =>
  MAIN_CHECK.replace(
    "    runs-on: ubuntu-latest",
    `    runs-on: ubuntu-latest\n${line}`,
  );
const withSecrets = (key: string, value: string): string =>
  withJobLine(`    secrets:\n      ${key}: \${{ secrets.${value} }}`);
const secretStep = (expression: string): string =>
  workflow([step("fast"), step(`\${{ ${expression} }}`)]);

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

const verdictOf = async (main?: string, head?: string) =>
  (await judge(main, head)).verdict;

const kindsOf = async (main?: string, head?: string) =>
  (await judge(main, head)).findings.map((item) => item.kind);

const says = async (main?: string, head?: string) =>
  (await judge(main, head)).findings.map((item) => item.reason).join("\n");

describe("a new right waits for the owner", () => {
  it("waits when a workflow grants a write that main does not grant", async () => {
    const head = MAIN_CHECK.replace(
      "  contents: read",
      "  contents: read\n  id-token: write",
    );
    expect(await kindsOf(MAIN_CHECK, head)).toEqual(["new-right"]);
    expect(await says(MAIN_CHECK, head)).toContain("id-token");
  });

  it("waits when a job grants a write that its main job did not grant", async () => {
    const head = withJobLine("    permissions:\n      contents: write");
    expect(await says(MAIN_CHECK, head)).toContain("in job fast");
  });

  it("passes when a workflow drops a write that main grants", async () => {
    const main = MAIN_CHECK.replace(
      "  contents: read",
      "  contents: read\n  id-token: write",
    );
    expect(await verdictOf(main, MAIN_CHECK)).toBe("passes");
  });

  it("passes when a new job asks for read rights only", async () => {
    const head = `${MAIN_CHECK}  lint:\n    runs-on: ubuntu-latest\n    permissions:\n      contents: read\n    steps: []\n`;
    expect(await verdictOf(MAIN_CHECK, head)).toBe("passes");
  });

  it("waits on a new workflow that grants rights, since main grants none", async () => {
    expect(await kindsOf(undefined, MAIN_CHECK)).toEqual(["new-right"]);
  });

  it("waits when a job drops its own permissions block and inherits wider rights", async () => {
    const head = WIDE.replace("    permissions:\n      contents: read\n", "");
    expect(await says(WIDE, head)).toContain("in job fast");
  });

  it("waits when the workflow drops its permissions block, which gives the default token rights", async () => {
    const found = await kindsOf(MAIN_CHECK, NO_BLOCK);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((kind) => kind === "new-right")).toBe(true);
  });

  it.each([
    ["write-all", "permissions: write-all"],
    ["id-token: write", "permissions:\n  id-token: write"],
  ])(
    "waits when a workflow with no block grants id-token as %s",
    async (_, block) => {
      expect(await says(NO_BLOCK, `${block}\n${NO_BLOCK}`)).toContain(
        "id-token",
      );
    },
  );
});

describe("a new secret in a workflow waits for the owner", () => {
  it.each([
    ["a plain name", "secrets.DEPLOY_KEY", "secrets.DEPLOY_KEY"],
    ["brackets", "secrets['DEPLOY_KEY']", "secrets.DEPLOY_KEY"],
    ["another case", "Secrets.DEPLOY_KEY", "secrets.DEPLOY_KEY"],
    ["a string literal", "format('{{0}}', secrets.KEY)", "secrets.KEY"],
    ["an unclosed string", "format('{{0}}, secrets.KEY)", "secrets.KEY"],
    ["the whole context", "toJSON(secrets)", "the whole secrets context"],
  ])(
    "waits when a step reads a secret main does not read, as %s",
    async (_, expression, expected) => {
      expect(await says(MAIN_CHECK, secretStep(expression))).toContain(
        expected,
      );
    },
  );

  it("passes when a workflow reads a secret that main already reads", async () => {
    const main = workflow([step("${{ secrets.DEPLOY_KEY }}")]);
    const head = workflow([step("${{ secrets.DEPLOY_KEY }}"), step("done")]);
    expect(await verdictOf(main, head)).toBe("passes");
  });

  it("waits when a job inherits every secret of its caller", async () => {
    const head = withJobLine("    secrets: inherit");
    expect(await kindsOf(MAIN_CHECK, head)).toEqual(["new-secret"]);
  });

  it.each([
    ["a new secret read", "DEPLOY_KEY", "DEPLOY_KEY", "secrets.DEPLOY_KEY"],
    ["a changed key", "OTHER_KEY", "STAGING_KEY", "changes its secrets: map"],
  ])(
    "waits when a job's secrets map changes, with %s",
    async (_, key, value, expected) => {
      const main = withSecrets("DEPLOY_KEY", "STAGING_KEY");
      expect(await says(main, withSecrets(key, value))).toContain(expected);
    },
  );

  it("ignores a comment that names a secret, so the head cannot use it for free", async () => {
    const main = workflow(["      # ${{ secrets.DEPLOY_KEY }}", step("fast")]);
    const head = workflow([step("fast"), step("${{ secrets.DEPLOY_KEY }}")]);
    expect(await kindsOf(main, head)).toContain("new-secret");
  });

  it("waits when a new job reads a secret that another job of main reads", async () => {
    const main = workflow([step("${{ secrets.DEPLOY_KEY }}")]);
    const head = `${main}  lint:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ${"$"}{{ secrets.DEPLOY_KEY }}\n`;
    expect(await says(main, head)).toContain("job lint");
  });
});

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

  it.each([
    ["after its steps", workflow([step("fast"), USES])],
    [
      "in a new job",
      `${MAIN_CHECK}  lint:\n    runs-on: ubuntu-latest\n    steps:\n${USES}\n`,
    ],
  ])("waits when a step with uses: is added %s", async (_, head) => {
    expect(await kindsOf(MAIN_CHECK, head)).toEqual(["weaker-rule"]);
  });

  it("passes a step added after main's steps when it has no uses:", async () => {
    const head = workflow([step("fast"), step("done")]);
    expect((await judge(MAIN_CHECK, head)).verdict).toBe("passes");
  });

  it("waits when a new workflow file has a step with uses:", async () => {
    expect(await kindsOf(undefined, workflow([step("fast"), USES]))).toContain(
      "weaker-rule",
    );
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
