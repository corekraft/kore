import { describe, expect, it } from "vitest";
import { WeakerCheck, type Side, type WeakerPorts } from "./weaker.js";

type Files = Record<string, string>;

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
const WIDE = MAIN_CHECK.replace("contents: read", "contents: write").replace(
  "    steps:",
  "    permissions:\n      contents: read\n    steps:",
);
const NO_BLOCK = MAIN_CHECK.replace("permissions:\n  contents: read\n", "");
const M = (text: string): Files => ({ [CHECK]: text });

const judge = (main: Files, head: Files) => {
  const files: Record<Side, Files> = { main, head };
  const ports: WeakerPorts = {
    paths: async () => [
      ...new Set([...Object.keys(main), ...Object.keys(head)]),
    ],
    read: async (side: Side, path: string) => files[side][path],
  };
  return new WeakerCheck(ports).run();
};

const kinds = async (main: Files, head: Files) =>
  (await judge(main, head)).findings.map((item) => item.kind);

const reasons = async (main: Files, head: Files) =>
  (await judge(main, head)).findings.map((item) => item.reason).join("\n");

describe("a new right waits for the owner", () => {
  it("waits when a workflow grants a write that main does not grant", async () => {
    const head = MAIN_CHECK.replace(
      "  contents: read",
      "  contents: read\n  id-token: write",
    );
    expect(await kinds(M(MAIN_CHECK), M(head))).toEqual(["new-right"]);
    expect(await reasons(M(MAIN_CHECK), M(head))).toContain("id-token");
  });

  it("waits when a job grants a write that its main job did not grant", async () => {
    const head = MAIN_CHECK.replace(
      "    runs-on: ubuntu-latest",
      "    runs-on: ubuntu-latest\n    permissions:\n      contents: write",
    );
    expect(await reasons(M(MAIN_CHECK), M(head))).toContain("in job fast");
  });

  it("passes when a workflow drops a write that main grants", async () => {
    const main = MAIN_CHECK.replace(
      "  contents: read",
      "  contents: read\n  id-token: write",
    );
    expect((await judge(M(main), M(MAIN_CHECK))).verdict).toBe("passes");
  });

  it("passes when a new job asks for read rights only", async () => {
    const head = `${MAIN_CHECK}  lint:\n    runs-on: ubuntu-latest\n    permissions:\n      contents: read\n    steps: []\n`;
    expect((await judge(M(MAIN_CHECK), M(head))).verdict).toBe("passes");
  });

  it("waits on a new workflow that grants rights, since main grants none", async () => {
    expect(await kinds({}, M(MAIN_CHECK))).toEqual(["new-right"]);
  });
});

describe("a change to the default token rights waits for the owner", () => {
  it("waits when a job drops its own permissions block and inherits wider rights", async () => {
    const head = WIDE.replace("    permissions:\n      contents: read\n", "");
    expect(await reasons(M(WIDE), M(head))).toContain("in job fast");
  });

  it("waits when the workflow drops its permissions block, which gives the default token rights", async () => {
    const found = await kinds(M(MAIN_CHECK), M(NO_BLOCK));
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((kind) => kind === "new-right")).toBe(true);
  });
});

describe("a new secret in a workflow waits for the owner", () => {
  it("waits when a step reads a secret that main does not read", async () => {
    const head = workflow([
      "      - run: echo fast",
      "        env:",
      "          KEY: ${{ secrets.DEPLOY_KEY }}",
    ]);
    expect(await reasons(M(MAIN_CHECK), M(head))).toContain(
      "secrets.DEPLOY_KEY",
    );
  });

  it("passes when a workflow reads a secret that main already reads", async () => {
    const main = workflow(["      - run: echo ${{ secrets.DEPLOY_KEY }}"]);
    const head = workflow([
      "      - run: echo ${{ secrets.DEPLOY_KEY }}",
      "      - run: echo done",
    ]);
    expect((await judge(M(main), M(head))).verdict).toBe("passes");
  });

  it("waits when a job inherits every secret of its caller", async () => {
    const head = MAIN_CHECK.replace(
      "    runs-on: ubuntu-latest",
      "    runs-on: ubuntu-latest\n    secrets: inherit",
    );
    expect(await kinds(M(MAIN_CHECK), M(head))).toEqual(["new-secret"]);
  });

  it("waits when a step reads a secret with brackets, and names the secret", async () => {
    const head = workflow(["      - run: echo ${{ secrets['DEPLOY_KEY'] }}"]);
    expect(await reasons(M(MAIN_CHECK), M(head))).toContain(
      "secrets.DEPLOY_KEY",
    );
  });

  it("waits when a step reads the whole secrets context", async () => {
    const head = workflow(["      - run: echo ${{ toJSON(secrets) }}"]);
    expect(await kinds(M(MAIN_CHECK), M(head))).toContain("new-secret");
  });
});

describe("a weaker workflow waits for the owner", () => {
  it("waits when a job is removed, and names the job", async () => {
    const main = MAIN_CHECK.replace(
      "  fast:",
      "  slow:\n    runs-on: ubuntu-latest\n    steps: []\n  fast:",
    );
    expect(await reasons(M(main), M(MAIN_CHECK))).toContain(
      "job slow is removed",
    );
  });

  it("waits when a job starts to pass on its own failure", async () => {
    const head = MAIN_CHECK.replace(
      "    runs-on: ubuntu-latest",
      "    runs-on: ubuntu-latest\n    continue-on-error: true",
    );
    expect(await kinds(M(MAIN_CHECK), M(head))).toEqual(["weaker-rule"]);
  });

  it("waits on a workflow file that main has and the head removes", async () => {
    expect(await reasons(M(MAIN_CHECK), {})).toContain(
      "workflow file is removed",
    );
  });

  it("waits when a step of a job is removed", async () => {
    const main = workflow([
      "      - run: echo fast",
      "      - run: echo check",
    ]);
    expect(await reasons(M(main), M(MAIN_CHECK))).toContain(
      "a step of job fast",
    );
  });

  it("waits when a step gains an if condition", async () => {
    const head = workflow(["      - if: false", "        run: echo fast"]);
    expect(await kinds(M(MAIN_CHECK), M(head))).toEqual(["weaker-rule"]);
  });
});

describe("a workflow the check cannot read waits for the owner", () => {
  it("waits when main holds a workflow that does not parse, and names main", async () => {
    expect(await reasons(M("jobs: ["), M(MAIN_CHECK))).toContain("on main");
  });

  it("waits on a workflow it cannot read, and names the file to fix", async () => {
    expect(await reasons(M(MAIN_CHECK), M("jobs: ["))).toContain(
      "Fix the file",
    );
  });
});

describe("a secret that main does not use in that job waits, whatever the spelling", () => {
  it("ignores a comment that names a secret, so the head cannot use it for free", async () => {
    const main = workflow([
      "      # ${{ secrets.DEPLOY_KEY }}",
      "      - run: echo fast",
    ]);
    const head = workflow([
      "      - run: echo fast",
      "      - run: echo ${{ secrets.DEPLOY_KEY }}",
    ]);
    expect(await kinds(M(main), M(head))).toContain("new-secret");
  });

  it("counts a secret name in another case as the same secret", async () => {
    const head = workflow(["      - run: echo ${{ Secrets.DEPLOY_KEY }}"]);
    expect(await reasons(M(MAIN_CHECK), M(head))).toContain(
      "secrets.DEPLOY_KEY",
    );
  });

  it("waits when a new job reads a secret that another job of main reads", async () => {
    const main = workflow(["      - run: echo ${{ secrets.DEPLOY_KEY }}"]);
    const head = `${main}  lint:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ${"$"}{{ secrets.DEPLOY_KEY }}\n`;
    expect(await reasons(M(main), M(head))).toContain("job lint");
  });
});

describe("a change to a job or the workflow outside its steps waits for the owner", () => {
  it("waits when a job gains an if condition", async () => {
    const head = MAIN_CHECK.replace(
      "    runs-on: ubuntu-latest",
      "    runs-on: ubuntu-latest\n    if: false",
    );
    expect(await reasons(M(MAIN_CHECK), M(head))).toContain(
      "job fast changes if",
    );
  });

  it("waits when the workflow adds an env block", async () => {
    const head = `env:\n  MODE: fast\n${MAIN_CHECK}`;
    expect(await reasons(M(MAIN_CHECK), M(head))).toContain(
      "the workflow changes env",
    );
  });
});
