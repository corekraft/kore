import { describe, expect, it } from "vitest";
import { SIGNERS, UNREADABLE } from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";
import { cockpitTriggerProblems } from "./workflow-permissions-cockpit.js";

const FILE = "cockpit-publish.yml";
const GATE =
  "github.ref == 'refs/heads/main' && vars.COCKPIT_PUBLISH == 'true'";
const WANT =
  "id-token: write, contents: read, issues: read, pull-requests: read";
const PERMISSIONS = [
  "      id-token: write",
  "      contents: read",
  "      issues: read",
  "      pull-requests: read",
].join("\n");
const TRIGGERS =
  "on:\n  schedule:\n    - cron: '0 * * * *'\n  push:\n    branches: [main]\n  workflow_dispatch:";

const cockpit = (
  over: {
    job?: string;
    permissions?: string;
    gate?: string | null;
    on?: string;
    extra?: string;
  } = {},
) => `name: cockpit-publish
${over.on ?? TRIGGERS}
permissions: {}
jobs:
  ${over.job ?? "publish"}:
${over.gate === null ? "" : `    if: ${over.gate ?? GATE}\n`}    runs-on: ubuntu-latest
    permissions:
${over.permissions ?? PERMISSIONS}
    steps:
      - run: echo publish
${over.extra ?? ""}`;

const check = (text: string, file = FILE) =>
  permissionProblems({ [file]: text }, true);

const notExact = (got: string) =>
  `${FILE}: job publish requests ${got}; it must request exactly ${WANT}, so drop the rest`;
const noGate = `${FILE}: job publish must run only on a main run with the switch on, so a manual run from a branch gets no token; set \`if: ${GATE}\``;

describe("permissionProblems: the cockpit publish job asks for an OIDC token", () => {
  it("accepts the job publish with exactly its four permissions, its gate and its triggers", () => {
    expect(check(cockpit())).toEqual([]);
  });

  it.each([
    [
      "one more scope",
      `${PERMISSIONS}\n      actions: read`,
      "id-token: write, contents: read, issues: read, pull-requests: read, actions: read",
    ],
    [
      "packages write",
      `${PERMISSIONS}\n      packages: write`,
      "id-token: write, contents: read, issues: read, pull-requests: read, packages: write",
    ],
    [
      "a write in place of a read",
      PERMISSIONS.replace("issues: read", "issues: write"),
      "id-token: write, contents: read, issues: write, pull-requests: read",
    ],
    [
      "no id-token",
      PERMISSIONS.replace("      id-token: write\n", ""),
      "contents: read, issues: read, pull-requests: read",
    ],
    [
      "a missing read",
      PERMISSIONS.replace("\n      issues: read", ""),
      "id-token: write, contents: read, pull-requests: read",
    ],
  ])("refuses the job publish with %s", (_case, permissions, got) => {
    expect(check(cockpit({ permissions }))).toEqual([notExact(got)]);
  });

  it("refuses the job publish with a blanket write-all", () => {
    expect(
      check(
        cockpit({ permissions: "      write-all" }).replace(
          "    permissions:\n      write-all",
          "    permissions: write-all",
        ),
      ),
    ).toEqual([notExact("write-all")]);
  });

  it("refuses the job publish with no permissions", () => {
    expect(
      check(cockpit().replace(/ {4}permissions:\n(?: {6}.*\n)+/, "")),
    ).toEqual([notExact("no scope")]);
  });
});

describe("permissionProblems: the cockpit publish job runs only on main with its switch", () => {
  it.each([
    ["no if", null],
    ["only the main gate", "github.ref == 'refs/heads/main'"],
    ["only the switch", "vars.COCKPIT_PUBLISH == 'true'"],
    ["a gate for any branch", "github.ref != ''"],
    ["an always gate", "always()"],
  ])("refuses the job publish with %s", (_case, gate) => {
    expect(check(cockpit({ gate }))).toEqual([noGate]);
  });
});

describe("permissionProblems: the cockpit file runs only on schedule, push to main and workflow_dispatch", () => {
  it.each(["pull_request", "pull_request_target", "workflow_call", "issues"])(
    "refuses the trigger %s",
    (trigger) => {
      const on = `${TRIGGERS}\n  ${trigger}:`;
      expect(check(cockpit({ on }))).toEqual([
        `${FILE}: must not run on ${trigger}; it may run only on schedule, push to main and workflow_dispatch, so remove the trigger`,
      ]);
    },
  );

  it.each([
    ["no branches", "  push:"],
    ["another branch", "  push:\n    branches: [develop]"],
    ["main and another branch", "  push:\n    branches: [main, develop]"],
    ["tags beside main", "  push:\n    branches: [main]\n    tags: ['v*']"],
  ])("refuses push with %s", (_case, push) => {
    const on = `on:\n  schedule:\n    - cron: '0 * * * *'\n${push}\n  workflow_dispatch:`;
    expect(check(cockpit({ on }))).toEqual([
      `${FILE}: push must run only on main; write \`push:\` with \`branches: [main]\` and no other key`,
    ]);
  });

  it("refuses a flow list that holds push, which runs on every branch", () => {
    expect(check(cockpit({ on: "on: [push, workflow_dispatch]" }))).toEqual([
      `${FILE}: push must run only on main; write \`push:\` with \`branches: [main]\` and no other key`,
    ]);
  });

  it("accepts push to main written with a quoted branch", () => {
    const on = TRIGGERS.replace("[main]", '["main"]');
    expect(check(cockpit({ on }))).toEqual([]);
  });

  it("refuses a pull_request trigger even on a job that holds no token", () => {
    const on = `${TRIGGERS}\n  pull_request:`;
    const text = cockpit({
      on,
      job: "lint",
      permissions: "      contents: read",
      gate: null,
    });
    expect(check(text)).toEqual([
      `${FILE}: must not run on pull_request; it may run only on schedule, push to main and workflow_dispatch, so remove the trigger`,
    ]);
  });

  it("reads a scalar number trigger as its text", () => {
    const text = cockpit({ on: "on: 123" });
    expect(permissionProblems({ [FILE]: text }, false)).toEqual([
      `${FILE}: must not run on 123; it may run only on schedule, push to main and workflow_dispatch, so remove the trigger`,
    ]);
  });

  it("refuses a mapping inside a flow list", () => {
    const on = "on: [pull_request, {schedule: null}]";
    expect(permissionProblems({ [FILE]: cockpit({ on }) }, false)).toEqual([
      UNREADABLE(FILE, "on: [pull_request, {schedule: null}]"),
    ]);
  });

  it("refuses a missing on value instead of reading no triggers", () => {
    expect(permissionProblems({ [FILE]: cockpit({ on: "" }) }, true)).toEqual([
      UNREADABLE(FILE, "on"),
    ]);
  });

  it("refuses a null on value instead of reading no triggers", () => {
    expect(
      permissionProblems({ [FILE]: cockpit({ on: "on: null" }) }, true),
    ).toEqual([UNREADABLE(FILE, "on: null")]);
  });
});

describe("cockpitTriggerProblems: an on value it cannot read", () => {
  it.each([
    ["missing", undefined],
    ["null", null],
  ])("refuses an on value that is %s", (_form, on) => {
    expect(cockpitTriggerProblems(FILE, on, "on")).toEqual([
      UNREADABLE(FILE, "on"),
    ]);
  });
});

describe("permissionProblems: the cockpit token belongs to the job publish of cockpit-publish.yml alone", () => {
  it("refuses id-token write on another job of the file", () => {
    expect(check(cockpit({ job: "report" }))).toEqual([
      `${FILE}: job report requests id-token: write; ${SIGNERS}`,
    ]);
  });

  it("refuses id-token write on a second job beside publish", () => {
    const extra = `  report:\n    runs-on: ubuntu-latest\n    permissions:\n      id-token: write\n    steps:\n      - run: echo report\n`;
    expect(check(cockpit({ extra }))).toEqual([
      `${FILE}: job report requests id-token: write; ${SIGNERS}`,
    ]);
  });

  it("accepts a read-only job beside publish", () => {
    const extra = `  lint:\n    runs-on: ubuntu-latest\n    permissions: {}\n    steps:\n      - run: echo lint\n`;
    expect(check(cockpit({ extra }))).toEqual([]);
  });

  it.each(["cockpit-publish-copy.yml", "publish.yml", "release.yaml"])(
    "refuses the job publish with its token in %s",
    (file) => {
      expect(check(cockpit(), file)).toEqual([
        `${file}: job publish requests id-token: write; ${SIGNERS}`,
      ]);
    },
  );

  it("refuses packages write on another job of the file", () => {
    const extra = `  report:\n    runs-on: ubuntu-latest\n    permissions:\n      packages: write\n    steps:\n      - run: echo report\n`;
    expect(check(cockpit({ extra }))).toEqual([
      `${FILE}: job report requests packages: write; ${SIGNERS}`,
    ]);
  });
});
