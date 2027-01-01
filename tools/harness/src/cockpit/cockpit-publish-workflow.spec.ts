import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const TEXT = readFileSync(
  join(
    import.meta.dirname,
    "../../../../.github/workflows/cockpit-publish.yml",
  ),
  "utf8",
);

const JOB_START = TEXT.indexOf("\n  publish:\n");
const TOP = TEXT.slice(0, JOB_START);
const JOB = TEXT.slice(JOB_START);
const STEPS = JOB.slice(JOB.indexOf("    steps:"));

describe("the cockpit publish workflow runs on a schedule and on main", () => {
  it("runs every 10 minutes", () => {
    expect(TEXT).toMatch(/^ {4}- cron: "\*\/10 \* \* \* \*"$/m);
  });

  it("runs on each push and on demand", () => {
    expect(TOP).toMatch(/^ {2}push:$/m);
    expect(TOP).toMatch(/^ {2}workflow_dispatch:$/m);
  });

  it("runs the publish job only on the main branch", () => {
    expect(JOB).toMatch(
      /^ {4}if: github\.ref == 'refs\/heads\/main' && vars\.COCKPIT_PUBLISH == 'true'$/m,
    );
  });
});

describe("the cockpit publish workflow grants token scopes on one job", () => {
  it("keeps the top level read-only with no id-token scope", () => {
    expect(TOP).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(TOP).not.toMatch(/id-token/);
  });

  it("gives the publish job id-token write beside three read scopes", () => {
    expect(JOB).toMatch(
      /^ {4}permissions:\n {6}contents: read\n {6}issues: read\n {6}pull-requests: read\n {6}id-token: write$/m,
    );
  });

  it("has one job, so id-token write sits on that job only", () => {
    expect(TEXT.match(/id-token: write/g)).toHaveLength(1);
    const jobKeys = TEXT.slice(TEXT.indexOf("\njobs:\n")).match(
      /^ {2}[\w-]+:$/gm,
    );
    expect(jobKeys).toEqual(["  publish:"]);
  });

  it("holds no repository secret", () => {
    expect(TEXT).not.toMatch(/secrets\./);
  });
});

describe("the cockpit publish workflow gates on its variable and runs the command", () => {
  it("gates the job on the COCKPIT_PUBLISH repository variable set to true", () => {
    expect(JOB).toMatch(/vars\.COCKPIT_PUBLISH == 'true'/);
  });

  it("sets the command's switch to 1 when the variable is on", () => {
    expect(STEPS).toMatch(/COCKPIT_PUBLISH: "1"/);
  });

  it("runs the cockpit publish command", () => {
    expect(STEPS).toMatch(/node skills\/bin\/harness\.mjs cockpit publish/);
  });

  it("leaves the OIDC audience to the command", () => {
    expect(TEXT).not.toMatch(/undercurrent-cockpit/);
  });

  it("never prints the OIDC request token", () => {
    expect(STEPS).not.toMatch(/echo .*ACTIONS_ID_TOKEN/);
  });
});

describe("the cockpit publish workflow posts one snapshot that carries the tiles check", () => {
  it("sets COCKPIT_TARGET to nonprod on the job, so the publish step posts to nonprod", () => {
    const jobEnv = JOB.slice(
      JOB.indexOf("    env:"),
      JOB.indexOf("    steps:"),
    );
    expect(jobEnv).toMatch(/^ {6}COCKPIT_TARGET: "nonprod"$/m);
  });

  it("runs the publish command with the platform commit, the kore-nonprod environment and its tiles route", () => {
    expect(STEPS).toMatch(
      /run: node skills\/bin\/harness\.mjs cockpit publish --platform-commit "\$COCKPIT_PLATFORM_COMMIT" --environment kore-nonprod --tiles-url https:\/\/undercurrent\.platform\.nonprod\.corekraft\.ca\/api\/tiles$/m,
    );
  });

  it("names the environment the snapshot contract fixtures use", () => {
    const fixture = readFileSync(
      join(import.meta.dirname, "fixtures/prod-down.json"),
      "utf8",
    );
    const name = /--environment (\S+)/.exec(STEPS)?.[1];
    expect(name).toBe("kore-nonprod");
    expect(fixture).toContain(`"${name}"`);
  });

  it("runs no second uptime step, so the uptime field posts only inside the snapshot", () => {
    expect(TEXT).not.toMatch(/cockpit uptime/);
    expect(STEPS.match(/^ {6}- name:/gm)).toHaveLength(4);
    expect(STEPS).not.toMatch(/Post the outside uptime check/);
  });
});

describe("the cockpit publish workflow fetches the platform commit before it posts", () => {
  const FETCH_AT = STEPS.indexOf("- name: Fetch the platform commit");
  const POST_AT = STEPS.indexOf("- name: Post the cockpit snapshot");

  it("runs the fetch step before the post step", () => {
    expect(FETCH_AT).toBeGreaterThan(-1);
    expect(FETCH_AT).toBeLessThan(POST_AT);
  });

  it("does not stop the post when the fetch fails", () => {
    const fetchStep = STEPS.slice(FETCH_AT, POST_AT);
    expect(fetchStep).toMatch(/^ {8}continue-on-error: true$/m);
  });

  it("fetches only a value that is a full 40 character commit, so an empty variable fetches nothing", () => {
    const fetchStep = STEPS.slice(FETCH_AT, POST_AT);
    expect(fetchStep).toMatch(
      /\[\[ "\$COCKPIT_PLATFORM_COMMIT" =~ \^\[0-9a-f\]\{40\}\$ \]\]/,
    );
    expect(fetchStep).toMatch(
      /git fetch --depth=1 origin "\$COCKPIT_PLATFORM_COMMIT"/,
    );
  });
});

describe("the cockpit publish workflow passes the platform commit variable through env", () => {
  it("sets the variable on the env of the fetch step and of the post step, never inside a run line", () => {
    const lines = STEPS.split("\n")
      .filter((line) => line.includes("vars.COCKPIT_PLATFORM_COMMIT"))
      .map((line) => line.trim());
    expect(lines).toEqual([
      "COCKPIT_PLATFORM_COMMIT: ${{ vars.COCKPIT_PLATFORM_COMMIT }}",
      "COCKPIT_PLATFORM_COMMIT: ${{ vars.COCKPIT_PLATFORM_COMMIT }}",
    ]);
  });
});

describe("the cockpit publish workflow pins its actions by digest", () => {
  it("pins each action to a 40-character commit digest", () => {
    const uses = TEXT.split("\n").filter((line) => /^\s*- uses:/.test(line));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) {
      expect(line).toMatch(/uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    }
  });
});
