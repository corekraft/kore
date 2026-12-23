import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import { madeUpSecrets } from "../../../image-secret-scan/made-up-secrets.mjs";
import { pagePorts, run } from "../../src/cli/index.js";
import { secretLines } from "../../src/evidence/index.js";
import { renderPrBody } from "../../src/judge/index.js";
import {
  ProcessRunner,
  type CommandContext,
  type RunOptions,
  type RunResult,
} from "../../src/runtime/index.js";
import {
  FakeGh,
  PR,
  RepoRunner,
  depsFor,
  makeFixture,
  type Fixture,
} from "./pr-evidence-support.js";

const RULE_FILE = "tools/image-secret-scan/rules.yaml";
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const forms = madeUpSecrets();

class ScanningRunner extends RepoRunner {
  override run(
    command: string,
    args: readonly string[],
    options: RunOptions = {},
  ): Promise<RunResult> {
    return command === "trufflehog"
      ? new ProcessRunner().run(command, args, options)
      : super.run(command, args, options);
  }
}

let fixture: Fixture;

beforeEach(async () => {
  fixture = await makeFixture();
  mkdirSync(dirname(join(fixture.root, RULE_FILE)), { recursive: true });
  copyFileSync(join(repo, RULE_FILE), join(fixture.root, RULE_FILE));
});

afterEach(() => {
  fixture.remove();
});

it.each(forms)(
  "pr evidence posts nothing for a body that holds a made-up value of the rule $name",
  async ({ name, value }) => {
    const gh = new FakeGh({
      head: fixture.head,
      base: fixture.base,
      labels: ["shape:impl"],
      body: renderPrBody({
        body: `Greet the world with ${value}`,
        pattern: "no-behaviour-change",
        issue: 2201,
      }).body,
    });
    const err: string[] = [];
    const diagram = join(fixture.scratch, "diagram.mmd");
    writeFileSync(diagram, "flowchart LR\n  greet --> world\n");
    const test = "node tests/greeting.spec.mjs";

    const code = await run(
      [
        "pr",
        "evidence",
        String(PR),
        "--run",
        test,
        "--diagram",
        diagram,
        "--test",
        test,
      ],
      depsFor(new ScanningRunner(gh), fixture, [], err),
    );

    expect(code).toBe(1);
    expect(err.join("")).toContain(`matched a secret the scan flags (${name})`);
    expect(err.join("")).not.toContain(value);
    expect([...gh.edits, ...gh.statuses]).toEqual([]);
  },
);

it("decision page publish names the rule file that a checkout lacks", async () => {
  const context = {
    deps: { runner: new ProcessRunner(), env: {} },
  } as unknown as CommandContext;

  await expect(
    pagePorts(context, fixture.scratch).scan("page.json", "title\n"),
  ).rejects.toThrow(join(fixture.scratch, RULE_FILE));
});

it("secret scan names the rule file that a checkout lacks", async () => {
  await expect(
    secretLines("ledger.jsonl", "a\n", new ProcessRunner(), fixture.scratch),
  ).rejects.toThrow(RULE_FILE);
});

it.each(forms)(
  "decision page publish refuses a page that holds a made-up value of the rule $name",
  async ({ name, value }) => {
    const context = {
      deps: { runner: new ProcessRunner(), env: {} },
    } as unknown as CommandContext;

    await expect(
      pagePorts(context, repo).scan("page.json", `title ${value}\n`),
    ).rejects.toThrow(
      `The secret scan flagged page.json (rule ${name}), so nothing was written.`,
    );
  },
);
