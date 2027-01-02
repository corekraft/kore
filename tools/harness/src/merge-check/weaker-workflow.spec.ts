import { describe, expect, it } from "vitest";
import { WeakerCheck, type Side, type WeakerPorts } from "./weaker.js";

const CHECK = ".github/workflows/check.yml";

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

const MAIN_CHECK = workflow(["      - run: echo fast"]);
const WIDE = [
  "permissions:",
  "  contents: write",
  "jobs:",
  "  fast:",
  "    runs-on: ubuntu-latest",
  "    permissions:",
  "      contents: read",
  "    steps:",
  "      - run: echo fast",
  "",
].join("\n");
const NO_BLOCK = MAIN_CHECK.replace("permissions:\n  contents: read\n", "");

const judge = (main: Record<string, string>, head: Record<string, string>) => {
  const files: Record<Side, Record<string, string>> = { main, head };
  const ports: WeakerPorts = {
    paths: async () => [
      ...new Set([...Object.keys(main), ...Object.keys(head)]),
    ],
    read: async (side: Side, path: string) => files[side][path],
  };
  return new WeakerCheck(ports).run();
};

describe("a new right in a workflow waits for the user", () => {
  it("waits when a workflow grants a write that main does not grant", async () => {
    const head = MAIN_CHECK.replace(
      "  contents: read",
      "  contents: read\n  id-token: write",
    );
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.verdict).toBe("waits");
    expect(report.findings).toEqual([
      {
        path: CHECK,
        kind: "new-right",
        reason: expect.stringContaining("id-token"),
      },
    ]);
  });

  it("waits when a job grants a write that its main job did not grant", async () => {
    const head = MAIN_CHECK.replace(
      "    runs-on: ubuntu-latest",
      "    runs-on: ubuntu-latest\n    permissions:\n      contents: write",
    );
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.findings).toEqual([
      {
        path: CHECK,
        kind: "new-right",
        reason: expect.stringContaining("job fast"),
      },
    ]);
  });

  it("passes when a workflow drops a write that main grants", async () => {
    const main = MAIN_CHECK.replace(
      "  contents: read",
      "  contents: read\n  id-token: write",
    );
    const report = await judge({ [CHECK]: main }, { [CHECK]: MAIN_CHECK });
    expect(report).toEqual({
      verdict: "passes",
      checked: [CHECK],
      findings: [],
    });
  });

  it("passes when a new job asks for read rights only", async () => {
    const head = `${MAIN_CHECK}  lint:\n    runs-on: ubuntu-latest\n    permissions:\n      contents: read\n    steps: []\n`;
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.verdict).toBe("passes");
  });

  it("waits on a new workflow that grants rights, since main grants none", async () => {
    const report = await judge({}, { [CHECK]: MAIN_CHECK });
    expect(report.findings.map((item) => item.kind)).toEqual(["new-right"]);
  });
});

describe("a change to the default token rights waits for the user", () => {
  it("waits when a job drops its own permissions block and inherits wider rights", async () => {
    const head = WIDE.replace("    permissions:\n      contents: read\n", "");
    const report = await judge({ [CHECK]: WIDE }, { [CHECK]: head });
    expect(report.findings).toEqual([
      {
        path: CHECK,
        kind: "new-right",
        reason: expect.stringContaining("job fast"),
      },
    ]);
  });

  it("waits when the workflow drops its permissions block, which gives the default token rights", async () => {
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: NO_BLOCK });
    expect(report.verdict).toBe("waits");
    expect(report.findings.every((item) => item.kind === "new-right")).toBe(
      true,
    );
  });
});

describe("a new secret in a workflow waits for the user", () => {
  it("waits when a step reads a secret that main does not read", async () => {
    const head = workflow([
      "      - run: echo fast",
      "        env:",
      "          KEY: ${{ secrets.DEPLOY_KEY }}",
    ]);
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.findings).toContainEqual({
      path: CHECK,
      kind: "new-secret",
      reason: expect.stringContaining("secrets.DEPLOY_KEY"),
    });
  });

  it("passes when a workflow reads a secret that main already reads", async () => {
    const main = workflow(["      - run: echo ${{ secrets.DEPLOY_KEY }}"]);
    const head = workflow([
      "      - run: echo ${{ secrets.DEPLOY_KEY }}",
      "      - run: echo done",
    ]);
    const report = await judge({ [CHECK]: main }, { [CHECK]: head });
    expect(report.verdict).toBe("passes");
  });

  it("waits when a job inherits every secret of its caller", async () => {
    const head = MAIN_CHECK.replace(
      "    runs-on: ubuntu-latest",
      "    runs-on: ubuntu-latest\n    secrets: inherit",
    );
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.findings.map((item) => item.kind)).toEqual(["new-secret"]);
  });

  it("waits when a step reads a secret with brackets, and names the secret", async () => {
    const head = workflow(["      - run: echo ${{ secrets['DEPLOY_KEY'] }}"]);
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.findings).toContainEqual({
      path: CHECK,
      kind: "new-secret",
      reason: expect.stringContaining("secrets.DEPLOY_KEY"),
    });
  });

  it("waits when a step reads the whole secrets context", async () => {
    const head = workflow(["      - run: echo ${{ toJSON(secrets) }}"]);
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.findings).toContainEqual(
      expect.objectContaining({ kind: "new-secret" }),
    );
  });
});

describe("a weaker workflow waits for the user", () => {
  it("waits when a job is removed, and names the job", async () => {
    const main = MAIN_CHECK.replace(
      "  fast:",
      "  slow:\n    runs-on: ubuntu-latest\n    steps: []\n  fast:",
    );
    const report = await judge({ [CHECK]: main }, { [CHECK]: MAIN_CHECK });
    expect(report.findings).toEqual([
      {
        path: CHECK,
        kind: "weaker-rule",
        reason: expect.stringContaining("job slow is removed"),
      },
    ]);
  });

  it("waits when a job starts to pass on its own failure", async () => {
    const head = MAIN_CHECK.replace(
      "    runs-on: ubuntu-latest",
      "    runs-on: ubuntu-latest\n    continue-on-error: true",
    );
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.findings.map((item) => item.kind)).toEqual(["weaker-rule"]);
  });

  it("waits on a workflow file that main has and the head removes", async () => {
    const report = await judge({ [CHECK]: MAIN_CHECK }, {});
    expect(report.findings).toEqual([
      {
        path: CHECK,
        kind: "weaker-rule",
        reason: expect.stringContaining("workflow file is removed"),
      },
    ]);
  });

  it("waits when a step of a job is removed", async () => {
    const main = workflow([
      "      - run: echo fast",
      "      - run: echo check",
    ]);
    const report = await judge({ [CHECK]: main }, { [CHECK]: MAIN_CHECK });
    expect(report.findings).toEqual([
      {
        path: CHECK,
        kind: "weaker-rule",
        reason: expect.stringContaining("a step of job fast"),
      },
    ]);
  });

  it("waits when a step gains an if condition", async () => {
    const head = workflow(["      - if: false", "        run: echo fast"]);
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.findings.map((item) => item.kind)).toEqual(["weaker-rule"]);
  });
});

describe("a workflow the check cannot read waits for the user", () => {
  it("waits when main holds a workflow that does not parse", async () => {
    const report = await judge({ [CHECK]: "jobs: [" }, { [CHECK]: MAIN_CHECK });
    expect(report.findings).toEqual([
      {
        path: CHECK,
        kind: "unreadable",
        reason: expect.stringContaining(CHECK),
      },
    ]);
  });

  it("waits on a workflow it cannot read, and names the file to fix", async () => {
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: "jobs: [" });
    expect(report.findings).toEqual([
      {
        path: CHECK,
        kind: "unreadable",
        reason: expect.stringContaining("Fix the file"),
      },
    ]);
  });
});
