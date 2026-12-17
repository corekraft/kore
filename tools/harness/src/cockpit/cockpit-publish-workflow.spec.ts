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

const UPTIME_STEP = STEPS.slice(
  STEPS.indexOf("      - name: Post the outside uptime check"),
);

describe("the cockpit publish workflow gives both steps the ingest address", () => {
  it("sets COCKPIT_INGEST_URL on the job, so the snapshot step and the uptime step both get it", () => {
    const jobEnv = JOB.slice(
      JOB.indexOf("    env:"),
      JOB.indexOf("    steps:"),
    );
    expect(jobEnv).toMatch(
      /^ {6}COCKPIT_INGEST_URL: "https:\/\/undercurrent\.platform\.nonprod\.corekraft\.ca\/api\/cockpit\/snapshots"$/m,
    );
  });

  it("sets no ingest address on a single step, so no step can miss it", () => {
    expect(STEPS).not.toMatch(/COCKPIT_INGEST_URL/);
  });
});

describe("the cockpit publish workflow runs the outside uptime check after the snapshot", () => {
  it("adds a step that runs even when the snapshot step fails", () => {
    expect(UPTIME_STEP).toMatch(/^ {8}if: always\(\)$/m);
  });

  it("runs the uptime command against the tiles route of the nonprod Undercurrent", () => {
    expect(UPTIME_STEP).toMatch(
      /run: node skills\/bin\/harness\.mjs cockpit uptime --environment nonprod --tiles-url https:\/\/undercurrent\.platform\.nonprod\.corekraft\.ca\/api\/tiles$/m,
    );
  });

  it("runs after the snapshot step, so the snapshot's failure cannot skip it", () => {
    expect(STEPS.indexOf("Post the cockpit snapshot")).toBeLessThan(
      STEPS.indexOf("Post the outside uptime check"),
    );
  });

  it("switches the uptime step on with COCKPIT_PUBLISH only, and holds no secret", () => {
    expect(UPTIME_STEP).toMatch(/COCKPIT_PUBLISH: "1"/);
    expect(UPTIME_STEP).not.toMatch(/secrets\.|COCKPIT_INGEST_TOKEN/);
  });

  it("keeps the uptime step behind the job's COCKPIT_PUBLISH gate", () => {
    expect(JOB).toMatch(
      /^ {4}if: github\.ref == 'refs\/heads\/main' && vars\.COCKPIT_PUBLISH == 'true'$/m,
    );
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
