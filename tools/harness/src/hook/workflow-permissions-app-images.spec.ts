// The app-images exception of the signer guard: the reusable workflow's `sign`
// job may hold id-token and packages write, and only when workflow_call is its
// sole trigger. Every other job, trigger and file still fails. The rules are the
// signer guard's (ADR 0044, ADR 0170, issue #1565).

import { describe, expect, it } from "vitest";
import { SIGNERS, appImages } from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

const SOLE =
  "app-images.yml: job sign may sign or push only when workflow_call is the sole trigger";
const OTHER_JOB = (job: string, scope: string) =>
  `app-images.yml: job ${job} requests ${scope}: write; only the sign job of app-images.yml may sign or push, so drop it`;

const images = (text: string) => permissionProblems({ "app-images.yml": text });

describe("permissionProblems: the app-images sign job with workflow_call alone", () => {
  it("accepts the sign job holding id-token and packages write when workflow_call is the only trigger", () => {
    expect(images(appImages())).toEqual([]);
  });

  it("accepts a read-only job beside the sign job", () => {
    const extra =
      "  lint:\n    runs-on: ubuntu-latest\n    permissions: {}\n    steps:\n      - run: echo lint\n";
    expect(images(appImages({ extra }))).toEqual([]);
  });
});

describe("permissionProblems: the app-images sign job refuses any other trigger", () => {
  it.each([
    [
      "push beside workflow_call",
      "  push:\n    branches: [main]\n  workflow_call:",
      "push, workflow_call",
    ],
    [
      "workflow_dispatch beside workflow_call",
      "  workflow_call:\n  workflow_dispatch:",
      "workflow_call, workflow_dispatch",
    ],
    [
      "pull_request beside workflow_call",
      "  pull_request:\n  workflow_call:",
      "pull_request, workflow_call",
    ],
    ["push with no workflow_call", "  push:", "push"],
  ])("refuses the sign job with %s", (_form, on, runs) => {
    expect(images(appImages({ on }))).toEqual([
      `${SOLE}, but app-images.yml runs on ${runs}; keep only \`on: workflow_call\``,
    ]);
  });
});

describe("permissionProblems: the app-images file grants signing scopes to one job only", () => {
  it.each(["id-token", "packages"])(
    "refuses %s write on a second job, naming the sign job",
    (scope) => {
      const line = `      ${scope}: write`;
      const extra = `  build:\n    runs-on: ubuntu-latest\n    permissions:\n${line}\n    steps:\n      - run: echo build\n`;
      expect(images(appImages({ extra }))).toEqual([
        OTHER_JOB("build", `${scope}`),
      ]);
    },
  );

  it("refuses a non-signing write on the sign job, as for any non-release workflow", () => {
    const permissions =
      "      contents: write\n      id-token: write\n      packages: write";
    expect(images(appImages({ permissions }))).toEqual([
      "app-images.yml: job sign requests contents: write; only release.yaml may write, so drop it",
    ]);
  });
});

describe("permissionProblems: the sign job's name and file are exact", () => {
  it("refuses the sign job by name in release.yaml, which names its own signers", () => {
    const text = appImages({ on: "  workflow_call:" }).replace(
      "name: app-images",
      "name: release",
    );
    expect(permissionProblems({ "release.yaml": text })).toEqual([
      `release.yaml: job sign requests id-token: write; ${SIGNERS}`,
      `release.yaml: job sign requests packages: write; ${SIGNERS}`,
    ]);
  });

  it("refuses the same sign job in a file with a look-alike name", () => {
    expect(permissionProblems({ "app-images-copy.yml": appImages() })).toEqual([
      `app-images-copy.yml: job sign requests id-token: write; ${SIGNERS}`,
      `app-images-copy.yml: job sign requests packages: write; ${SIGNERS}`,
    ]);
  });

  it("refuses a sign job named differently, as an unknown signer", () => {
    expect(images(appImages({ job: "publish" }))).toEqual([
      `app-images.yml: job publish requests id-token: write; only the sign job of app-images.yml may sign or push, so drop it`,
      `app-images.yml: job publish requests packages: write; only the sign job of app-images.yml may sign or push, so drop it`,
    ]);
  });
});
