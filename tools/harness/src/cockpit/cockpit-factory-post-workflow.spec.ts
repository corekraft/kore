import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const TEXT = readFileSync(
  join(
    import.meta.dirname,
    "../../../../.github/workflows/cockpit-factory-post.yml",
  ),
  "utf8",
);

const JOB_START = TEXT.indexOf("\n  post:\n");
const TOP = TEXT.slice(0, JOB_START);
const JOB = TEXT.slice(JOB_START);
const STEPS = JOB.slice(JOB.indexOf("    steps:"));

describe("the cockpit factory post workflow runs on dispatch only", () => {
  it("has the workflow_dispatch trigger and no other trigger", () => {
    const on = TOP.slice(TOP.indexOf("\non:\n"), TOP.indexOf("\npermissions:"));
    expect(on.match(/^ {2}[\w-]+:/gm)).toEqual(["  workflow_dispatch:"]);
  });

  it("takes one input, record, that is required", () => {
    const inputs = TOP.slice(
      TOP.indexOf("    inputs:"),
      TOP.indexOf("\npermissions:"),
    );
    expect(inputs.match(/^ {6}[\w-]+:$/gm)).toEqual(["      record:"]);
    expect(inputs).toMatch(/^ {8}required: true$/m);
    expect(inputs).toMatch(/^ {8}type: string$/m);
    expect(inputs).toMatch(/16 KiB/);
    expect(inputs).toMatch(/factory record/);
    expect(inputs).toMatch(
      /apps\/undercurrent\/schema\/factory-record\.schema\.json/,
    );
  });

  it("runs the job only on the main branch with the variable on", () => {
    expect(JOB).toMatch(
      /^ {4}if: github\.ref == 'refs\/heads\/main' && vars\.COCKPIT_PUBLISH == 'true'$/m,
    );
  });
});

describe("the cockpit factory post workflow grants token scopes on one job", () => {
  it("keeps the top level read-only with no id-token scope", () => {
    expect(TOP).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(TOP).not.toMatch(/id-token/);
  });

  it("gives the job contents read and id-token write only", () => {
    expect(JOB).toMatch(
      /^ {4}permissions:\n {6}contents: read\n {6}id-token: write$/m,
    );
  });

  it("has one job, so id-token write sits on that job only", () => {
    expect(TEXT.match(/id-token: write/g)).toHaveLength(1);
    const jobKeys = TEXT.slice(TEXT.indexOf("\njobs:\n")).match(
      /^ {2}[\w-]+:$/gm,
    );
    expect(jobKeys).toEqual(["  post:"]);
  });

  it("holds no repository secret and no token literal", () => {
    expect(TEXT).not.toMatch(/secrets\./);
    expect(TEXT).not.toMatch(/ghp_|github_pat_|eyJ[\w-]{10,}/);
  });
});

describe("the cockpit factory post workflow queues its runs in one group", () => {
  it("groups every run under one constant name and never cancels", () => {
    expect(TEXT).toMatch(
      /^concurrency:\n {2}group: cockpit-factory-post\n {2}cancel-in-progress: false$/m,
    );
    expect(TEXT).not.toMatch(/fromJSON/);
  });
});

describe("the cockpit factory post workflow checks the record before it asks for a token", () => {
  const checkAt = STEPS.indexOf("Check the record");
  const postAt = STEPS.indexOf("Request the OIDC token and post the record");

  it("runs check out, check, the read of the environments, the step that asks for the token and posts, then the read with no session", () => {
    const envsAt = STEPS.indexOf("Read the two environments");
    expect(STEPS.match(/^ {6}- (?:name|uses):.*$/gm)).toHaveLength(5);
    expect(STEPS.indexOf("actions/checkout@")).toBeLessThan(checkAt);
    expect(checkAt).toBeGreaterThan(-1);
    expect(checkAt).toBeLessThan(envsAt);
    expect(envsAt).toBeLessThan(postAt);
  });

  it("keeps the token in one step and never writes to GITHUB_ENV or GITHUB_OUTPUT", () => {
    expect(TEXT).not.toMatch(/GITHUB_ENV|GITHUB_OUTPUT/);
    expect(STEPS).not.toMatch(/COCKPIT_FACTORY_TOKEN/);
    expect(STEPS.match(/ACTIONS_ID_TOKEN_REQUEST_URL/g)).toHaveLength(1);
  });

  it("reads the record from the event file, so neither a step env nor the script text carries it", () => {
    expect(STEPS).toMatch(
      /^ {10}jq -j '\.inputs\.record' "\$GITHUB_EVENT_PATH" > "\$RUNNER_TEMP\/record\.json"$/m,
    );
    expect(TEXT).not.toMatch(/^\s*RECORD:/m);
    const mentions = TEXT.split("\n")
      .filter((line) => line.includes("inputs.record"))
      .map((line) => line.trim());
    expect(mentions).toEqual([
      `jq -j '.inputs.record' "$GITHUB_EVENT_PATH" > "$RUNNER_TEMP/record.json"`,
    ]);
    const runs =
      STEPS.match(/^ {8}run: [\s\S]*?(?=^ {6}- |(?![\s\S]))/gm) ?? [];
    expect(runs.length).toBeGreaterThan(0);
    for (const run of runs) {
      expect(run).not.toMatch(/\$\{\{/);
    }
  });

  it("checks the record against the factory schema with the schema checker", () => {
    expect(STEPS).toMatch(
      /node apps\/undercurrent\/schema\/check-cli\.mjs apps\/undercurrent\/schema\/factory-record\.schema\.json "\$RUNNER_TEMP\/record\.json"/,
    );
  });

  it("refuses an owner name and a token-shaped string after the schema check, in the same step", () => {
    const step = STEPS.slice(
      checkAt,
      STEPS.indexOf("      - name: Read the two environments\n"),
    );
    const schemaAt = step.indexOf("schema/check-cli.mjs");
    expect(schemaAt).toBeGreaterThan(-1);
    expect(
      step.indexOf(
        'node apps/undercurrent/schema/check-factory-redaction.mjs "$RUNNER_TEMP/record.json"\n',
      ),
    ).toBeGreaterThan(schemaAt);
    expect(step).not.toMatch(/\|\||continue-on-error|set \+e/);
  });
});

describe("the cockpit factory post workflow keeps the run log clean", () => {
  it("never echoes the record or the token", () => {
    const touches = STEPS.split("\n")
      .filter((line) =>
        /record\.json|RUNNER_TEMP|GITHUB_EVENT_PATH|inputs\.record|github\.event\b/.test(
          line,
        ),
      )
      .map((line) => line.trim());
    expect(touches).toEqual([
      `jq -j '.inputs.record' "$GITHUB_EVENT_PATH" > "$RUNNER_TEMP/record.json"`,
      `node apps/undercurrent/schema/check-cli.mjs apps/undercurrent/schema/factory-record.schema.json "$RUNNER_TEMP/record.json"`,
      `node apps/undercurrent/schema/check-factory-redaction.mjs "$RUNNER_TEMP/record.json"`,
      `rm -f "$RUNNER_TEMP/tiles"`,
      `status=$(curl -sS -o "$RUNNER_TEMP/tiles" -w '%{http_code}' --max-time 30 "$1") || true`,
      `if jq -es '.[0].seq | type == "number"' "$RUNNER_TEMP/tiles" > /dev/null 2>&1; then`,
      `jq -cj --arg nonprod "$nonprod" --arg prod "$prod" '.envs = {nonprod: $nonprod, prod: $prod}' "$RUNNER_TEMP/record.json" > "$RUNNER_TEMP/read.json"`,
      `mv "$RUNNER_TEMP/read.json" "$RUNNER_TEMP/record.json"`,
      String.raw`status=$(printf 'header = "Authorization: Bearer %s"\n' "$value" | curl -sS -K - -o /dev/null -w '%{http_code}' -X POST -H "Content-Type: application/json" --data-binary "@$RUNNER_TEMP/record.json" "$COCKPIT_FACTORY_URL") || status="none"`,
    ]);
    const echoes = STEPS.split("\n").filter(
      (line) => /echo /.test(line) && !/::add-mask::/.test(line),
    );
    for (const line of echoes) {
      expect(line).not.toMatch(/\$(value|ACTIONS_ID)/);
    }
    expect(STEPS).not.toMatch(/set -x|xtrace/);
  });
});

describe("the cockpit factory post workflow posts with the OIDC token", () => {
  it("asks for the token with the undercurrent-cockpit audience and masks it", () => {
    expect(STEPS).toMatch(/audience=undercurrent-cockpit/);
    expect(STEPS).toMatch(/::add-mask::/);
  });

  it("posts to the nonprod factory route with a bearer header", () => {
    expect(TEXT).toMatch(
      /^ {6}COCKPIT_FACTORY_URL: "https:\/\/undercurrent\.platform\.nonprod\.corekraft\.ca\/api\/cockpit\/factory"$/m,
    );
    expect(STEPS).toMatch(/Authorization: Bearer/);
    expect(STEPS).toMatch(/curl /);
  });

  it("fails on any answer other than 202 and prints the status code only", () => {
    expect(STEPS).toMatch(/-w '%\{http_code\}'/);
    expect(STEPS).toMatch(/-o \/dev\/null/);
    expect(STEPS).toMatch(/"\$status" != "202"/);
    expect(STEPS).toMatch(/exit 1/);
  });

  it("keeps the token out of the arguments of curl", () => {
    expect(STEPS).not.toMatch(/-H "Authorization: Bearer \$/);
    expect(STEPS).toMatch(/curl[^\n]* -K -/);
  });
});

describe("the cockpit factory post workflow reads the snapshot with no session", () => {
  const readAt = STEPS.indexOf(
    "      - name: Read the snapshot with no session\n",
  );
  const read = STEPS.slice(readAt);

  it("reads after the post, also when an earlier step failed", () => {
    expect(readAt).toBeGreaterThan(
      STEPS.indexOf("Request the OIDC token and post the record"),
    );
    expect(read).toMatch(/^ {8}if: always\(\)$/m);
    expect(read).not.toMatch(/continue-on-error/);
  });

  it("points the read at the nonprod snapshot route and hands it no token", () => {
    expect(TEXT).toMatch(
      /^ {6}COCKPIT_SNAPSHOT_URL: "https:\/\/undercurrent\.platform\.nonprod\.corekraft\.ca\/api\/cockpit\/snapshot"$/m,
    );
    expect(read).not.toMatch(/ACTIONS_ID|\$value|\$\{\{/);
  });
});

describe("the cockpit factory post workflow reads the two environments", () => {
  const step = STEPS.slice(
    STEPS.indexOf("      - name: Read the two environments\n"),
    STEPS.indexOf("      - name: Request the OIDC token and post the record\n"),
  );

  it("points the read at the public tiles route of nonprod and of prod", () => {
    expect(TEXT).toMatch(
      /^ {6}COCKPIT_NONPROD_TILES_URL: "https:\/\/undercurrent\.platform\.nonprod\.corekraft\.ca\/api\/tiles"$/m,
    );
    expect(TEXT).toMatch(
      /^ {6}COCKPIT_PROD_TILES_URL: "https:\/\/undercurrent\.platform\.corekraft\.ca\/api\/tiles"$/m,
    );
  });

  it("reads public names only, with no token and no cluster tool", () => {
    expect(step).not.toMatch(/ACTIONS_ID|\$value|\$\{\{/);
    expect(TEXT).not.toMatch(/kubectl|kubeconfig/i);
  });
});

describe("the cockpit factory post workflow pins its actions by digest", () => {
  it("pins each action to the 40-character digest that the publish workflow uses", () => {
    const uses = TEXT.split("\n").filter((line) => /^\s*- uses:/.test(line));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) {
      expect(line).toMatch(/uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    }
    const publish = readFileSync(
      join(
        import.meta.dirname,
        "../../../../.github/workflows/cockpit-publish.yml",
      ),
      "utf8",
    );
    for (const line of uses) {
      expect(publish).toContain(line.trim().replace(/^- /, ""));
    }
  });

  it("checks out without keeping the token", () => {
    expect(STEPS).toMatch(/persist-credentials: false/);
  });
});
