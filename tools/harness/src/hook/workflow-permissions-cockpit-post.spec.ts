import { describe, expect, it } from "vitest";
import { SIGNERS } from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

const GATE =
  "github.ref == 'refs/heads/main' && vars.COCKPIT_PUBLISH == 'true'";
const LANE = "cockpit-lane-post.yml";
const FACTORY = "cockpit-factory-post.yml";
const LANE_ON =
  "on:\n  workflow_dispatch:\n    inputs:\n      record:\n        type: string";
const LANE_WANT = "id-token: write, contents: read";
const scopesOf = (...scopes: string[]) =>
  scopes.map((scope) => `      ${scope}`).join("\n");
const check = (text: string, file: string) =>
  permissionProblems({ [file]: text }, true);
const lanePost = ({
  job = "post",
  permissions = scopesOf("id-token: write", "contents: read"),
  gate = GATE as string | null,
  on = LANE_ON,
  extra = "",
} = {}) => `name: cockpit-post
${on}
permissions: {}
jobs:
  ${job}:
${gate === null ? "" : `    if: ${gate}\n`}    runs-on: ubuntu-latest
    permissions:
${permissions}
    steps:
      - run: echo post
${extra}`;
const signers = (job: string, scope: string, file: string) =>
  `${file}: job ${job} requests ${scope}; ${SIGNERS}`;
const second = (name: string, scope: string) =>
  `  ${name}:\n    runs-on: ubuntu-latest\n    permissions:\n      ${scope}\n    steps:\n      - run: echo ${name}\n`;
const refused = (trigger: string, file: string) =>
  `${file}: must not run on ${trigger}; it may run only on workflow_dispatch, so remove the trigger`;

describe.each([LANE, FACTORY])(
  "permissionProblems: %s: the job asks for an OIDC token",
  (file) => {
    it.each(["on: workflow_dispatch", LANE_ON])(
      "accepts the job post with its two scopes, its gate and workflow_dispatch alone",
      (on) => {
        expect(check(lanePost({ on }), file)).toEqual([]);
      },
    );

    it.each([
      [
        "packages write",
        ["id-token: write", "contents: read", "packages: write"],
      ],
      [
        "contents write in place of read",
        ["id-token: write", "contents: write"],
      ],
      [
        "one more read scope",
        ["id-token: write", "contents: read", "actions: read"],
      ],
      ["no id-token", ["contents: read"]],
      ["no contents", ["id-token: write"]],
    ])("refuses the job post with %s", (_case, scopes) => {
      const permissions = scopesOf(...scopes);
      expect(check(lanePost({ permissions }), file)).toEqual([
        `${file}: job post requests ${scopes.join(", ")}; it must request exactly ${LANE_WANT}, so drop the rest`,
      ]);
    });

    it("refuses the job post with a blanket write-all", () => {
      const text = lanePost().replace(
        /    permissions:\n.*\n.*\n/,
        "    permissions: write-all\n",
      );
      expect(check(text, file)).toEqual([
        `${file}: job post requests write-all; it must request exactly ${LANE_WANT}, so drop the rest`,
      ]);
    });

    it.each([
      ["no if", null],
      ["only the main gate", "github.ref == 'refs/heads/main'"],
      ["only the switch", "vars.COCKPIT_PUBLISH == 'true'"],
      ["a gate for any branch", "github.ref != ''"],
      ["an always gate", "always()"],
    ])("refuses the job post with %s", (_case, gate) => {
      expect(check(lanePost({ gate }), file)).toEqual([
        `${file}: job post must run only on a main run with the switch on, so a manual run from a branch gets no token; set \`if: ${GATE}\``,
      ]);
    });
  },
);

describe.each([LANE, FACTORY])(
  "permissionProblems: %s: the file runs only on workflow_dispatch",
  (file) => {
    it.each(["schedule", "push", "pull_request", "pull_request_target"])(
      "refuses the trigger %s beside workflow_dispatch",
      (trigger) => {
        const on = `${LANE_ON}\n  ${trigger}:`;
        expect(check(lanePost({ on }), file)).toEqual([refused(trigger, file)]);
      },
    );

    it.each([
      ["schedule alone", "on:\n  schedule:", "schedule"],
      ["push to main", `${LANE_ON}\n  push:\n    branches: [main]`, "push"],
      ["a flow list that holds push", "on: [push, workflow_dispatch]", "push"],
      ["a bare pull_request", "on: pull_request", "pull_request"],
    ])("refuses %s", (_case, on, trigger) => {
      expect(check(lanePost({ on }), file)).toEqual([refused(trigger, file)]);
    });

    it("refuses a pull_request trigger even on a job that holds no token", () => {
      const text = lanePost({
        on: `${LANE_ON}\n  pull_request:`,
        job: "lint",
        permissions: scopesOf("contents: read"),
        gate: null,
      });
      expect(check(text, file)).toEqual([refused("pull_request", file)]);
    });
  },
);

describe.each([LANE, FACTORY])(
  "permissionProblems: %s: the token belongs to the job post of this file alone",
  (file) => {
    it.each(["report", "publish"])(
      "refuses id-token write on the job %s of the file",
      (job) => {
        expect(check(lanePost({ job }), file)).toEqual([
          signers(job, "id-token: write", file),
        ]);
      },
    );

    it.each([
      ["id-token", SIGNERS],
      ["packages", SIGNERS],
      ["contents", "only release.yaml may write, so drop it"],
    ])("refuses %s write on a second job beside post", (scope, why) => {
      const extra = second("report", `${scope}: write`);
      expect(check(lanePost({ extra }), file)).toEqual([
        `${file}: job report requests ${scope}: write; ${why}`,
      ]);
    });

    it("accepts a read-only job beside post", () => {
      const extra = second("lint", "contents: read");
      expect(check(lanePost({ extra }), file)).toEqual([]);
    });

    it.each([
      "cockpit-lane-post-copy.yml",
      "cockpit-factory-post-copy.yml",
      "lane-post.yml",
      "factory-post.yml",
      "cockpit-publish.yml",
      "release.yaml",
    ])("refuses the job post with its token in %s", (other) => {
      expect(check(lanePost(), other)).toEqual([
        signers("post", "id-token: write", other),
      ]);
    });
  },
);
