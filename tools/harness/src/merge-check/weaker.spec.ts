import { describe, expect, it } from "vitest";
import {
  WeakerCheck,
  type Side,
  type WeakerPorts,
  type WeakerReport,
} from "./weaker.js";

const CHECK = ".github/workflows/check.yml";
const RULES = ".github/rulesets/main.json";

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

const DELETION = { type: "deletion" };

const rulesetText = (
  approvals: number,
  rules: unknown[] = [DELETION],
  bypass: unknown[] = [],
): string =>
  JSON.stringify({
    name: "main",
    target: "branch",
    rules: [
      ...rules,
      {
        type: "pull_request",
        parameters: {
          required_approving_review_count: approvals,
          allowed_merge_methods: ["squash"],
        },
      },
    ],
    bypass_actors: bypass,
  });

function fakePorts(
  main: Record<string, string>,
  head: Record<string, string>,
): WeakerPorts {
  const files: Record<Side, Record<string, string>> = { main, head };
  return {
    paths: async () => [
      ...new Set([...Object.keys(main), ...Object.keys(head)]),
    ],
    read: async (side: Side, path: string) => files[side][path],
  };
}

const judge = (
  main: Record<string, string>,
  head: Record<string, string>,
): Promise<WeakerReport> => new WeakerCheck(fakePorts(main, head)).run();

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
});

describe("a new secret in a workflow waits for the user", () => {
  it("waits when a step reads a secret that main does not read", async () => {
    const head = workflow([
      "      - run: echo fast",
      "        env:",
      "          KEY: ${{ secrets.DEPLOY_KEY }}",
    ]);
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.findings).toEqual([
      {
        path: CHECK,
        kind: "new-secret",
        reason: expect.stringContaining("secrets.DEPLOY_KEY"),
      },
    ]);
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
});

describe("a stricter workflow passes", () => {
  it("passes when a new job asks for read rights only", async () => {
    const head = `${MAIN_CHECK}  lint:\n    runs-on: ubuntu-latest\n    permissions:\n      contents: read\n    steps: []\n`;
    const report = await judge({ [CHECK]: MAIN_CHECK }, { [CHECK]: head });
    expect(report.verdict).toBe("passes");
  });
});

describe("a ruleset is judged against main", () => {
  it("passes when a pull request requires one more approval", async () => {
    const report = await judge(
      { [RULES]: rulesetText(1) },
      { [RULES]: rulesetText(2) },
    );
    expect(report.verdict).toBe("passes");
  });

  it("waits when a pull request requires one approval fewer, and names the field", async () => {
    const report = await judge(
      { [RULES]: rulesetText(2) },
      { [RULES]: rulesetText(1) },
    );
    expect(report.findings).toEqual([
      {
        path: RULES,
        kind: "weaker-rule",
        reason: expect.stringContaining(
          "required_approving_review_count is lowered",
        ),
      },
    ]);
  });

  it("waits when a rule is removed, and names the rule", async () => {
    const report = await judge(
      { [RULES]: rulesetText(1) },
      { [RULES]: rulesetText(1, []) },
    );
    expect(report.findings).toEqual([
      {
        path: RULES,
        kind: "weaker-rule",
        reason: expect.stringContaining("the rule deletion is removed"),
      },
    ]);
  });

  it("waits when a ruleset adds a bypass actor", async () => {
    const actor = { actor_type: "Team", actor_id: 1, bypass_mode: "always" };
    const report = await judge(
      { [RULES]: rulesetText(1) },
      { [RULES]: rulesetText(1, [DELETION], [actor]) },
    );
    expect(report.findings.map((item) => item.reason)).toEqual([
      expect.stringContaining("bypass_actors gains an actor"),
    ]);
  });
});

describe("the check reads only workflows and rulesets", () => {
  it("passes with the two governed files listed when nothing changes", async () => {
    const files = {
      [CHECK]: MAIN_CHECK,
      [RULES]: rulesetText(1),
      "docs/index.md": "text",
    };
    const report = await judge(files, files);
    expect(report).toEqual({
      verdict: "passes",
      checked: [RULES, CHECK],
      findings: [],
    });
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
