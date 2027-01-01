import { describe, expect, it } from "vitest";
import {
  SIGNERS,
  UNREADABLE,
  appImages,
} from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

const SOLE =
  "app-images.yml: job sign may sign or push only when workflow_call is the sole trigger";
const OTHER_JOB = (job: string, scope: string) =>
  `app-images.yml: job ${job} requests ${scope}: write; only the sign job of app-images.yml may sign or push, so drop it`;

const images = (text: string) =>
  permissionProblems({ "app-images.yml": text }, true);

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

const withOn = (on: string) =>
  images(appImages().replace("on:\n  workflow_call:", on));

describe("permissionProblems: the app-images on: value the guard cannot read whole", () => {
  it.each([
    ["pull_request_target", "pull_request_target"],
    ["push", "push"],
  ])(
    "refuses a wrapped flow list with %s as the second item",
    (_form, second) => {
      expect(withOn(`on: [workflow_call,\n  ${second}]`)).toEqual([
        UNREADABLE("app-images.yml", "on: [workflow_call,"),
      ]);
    },
  );

  it("refuses a block trigger line that is not a key, such as an explicit key", () => {
    expect(withOn("on:\n  workflow_call:\n  ? push")).toEqual([
      UNREADABLE("app-images.yml", "? push"),
    ]);
  });

  it("refuses a one-line flow mapping, which the reader cannot split into triggers", () => {
    expect(withOn("on: {workflow_call: null}")).toEqual([
      UNREADABLE("app-images.yml", "on: {workflow_call: null}"),
    ]);
  });

  it("refuses a second on: key, which the reader would overwrite", () => {
    expect(withOn("on:\n  workflow_call:\non:\n  push:")).toEqual([
      "app-images.yml: line 3: workflow YAML parse error: Map keys must be unique; fix the YAML so the whole workflow reads",
    ]);
  });

  it("keeps the one-line list with pull_request_target refused on its second trigger", () => {
    expect(withOn("on: [workflow_call, pull_request_target]")).toEqual([
      `${SOLE}, but app-images.yml runs on workflow_call, pull_request_target; keep only \`on: workflow_call\``,
    ]);
  });

  it("keeps the one-line list of workflow_call alone accepted", () => {
    expect(withOn("on: [workflow_call]")).toEqual([]);
  });
});

const withOnFlagOff = (on: string) =>
  permissionProblems(
    { "app-images.yml": appImages().replace("on:\n  workflow_call:", on) },
    false,
  );

describe("permissionProblems: with the flag off, the app-images on: value keeps its verdicts", () => {
  it.each(["pull_request_target", "push"])(
    "refuses a wrapped flow list with %s as the second item",
    (second) => {
      expect(withOnFlagOff(`on: [workflow_call,\n  ${second}]`)).toEqual([
        `${SOLE}, but app-images.yml runs on workflow_call, ${second}; keep only \`on: workflow_call\``,
      ]);
    },
  );

  it("refuses an explicit key line that adds push", () => {
    expect(withOnFlagOff("on:\n  workflow_call:\n  ? push")).toEqual([
      `${SOLE}, but app-images.yml runs on workflow_call, push; keep only \`on: workflow_call\``,
    ]);
  });

  it("refuses a second on: key by the trigger of the key the reader keeps", () => {
    expect(withOnFlagOff("on:\n  workflow_call:\non:\n  push:")).toEqual([
      "app-images.yml: line 3: workflow YAML parse error: Map keys must be unique; fix the YAML so the whole workflow reads",
    ]);
  });

  it("accepts a one-line flow mapping that holds only workflow_call", () => {
    expect(withOnFlagOff("on: {workflow_call: null}")).toEqual([]);
  });

  it("keeps the one-line list of workflow_call alone accepted", () => {
    expect(withOnFlagOff("on: [workflow_call]")).toEqual([]);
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

describe("permissionProblems: the base job of app-images reads the platform commit with id-token and holds no other signing scope", () => {
  const base = (permissions: string) =>
    `  base:\n    runs-on: ubuntu-latest\n    permissions:\n${permissions}\n    steps:\n      - run: echo base\n`;

  it("accepts id-token write on the base job beside contents and packages read", () => {
    const extra = base(
      "      contents: read\n      id-token: write\n      packages: read",
    );
    expect(images(appImages({ extra }))).toEqual([]);
  });

  it("refuses packages write on the base job, since only the sign job may push", () => {
    const extra = base("      id-token: write\n      packages: write");
    expect(images(appImages({ extra }))).toEqual([
      OTHER_JOB("base", "packages"),
    ]);
  });

  it("refuses id-token write on the base job of a file with a look-alike name", () => {
    const extra = base("      id-token: write");
    expect(
      permissionProblems({ "app-images-copy.yml": appImages({ extra }) }),
    ).toContain(
      `app-images-copy.yml: job base requests id-token: write; ${SIGNERS}`,
    );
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
