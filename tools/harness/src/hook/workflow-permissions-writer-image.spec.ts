import { describe, expect, it } from "vitest";
import {
  SIGNERS,
  UNREADABLE,
  appImages,
  fakeFs,
  port,
} from "./workflow-permissions-support.js";
import {
  permissionProblems,
  workflowProblems,
} from "./workflow-permissions.js";

const WRITER_FILE = "agent-writer-image.yml";
const WRITER_JOB = "build-agent-writer-image";
const WRITER_SOLE = `${WRITER_FILE}: job ${WRITER_JOB} may sign or push only when workflow_dispatch is the sole trigger`;
const WRITER_ONLY = `only the ${WRITER_JOB} job of ${WRITER_FILE} may sign or push, so drop it`;

const writerImage = (
  over: {
    on?: string;
    job?: string;
    permissions?: string;
    extra?: string;
  } = {},
) => `name: agent-writer-image
on:
${over.on ?? "  workflow_dispatch:"}
permissions: {}
jobs:
  ${over.job ?? WRITER_JOB}:
    runs-on: ubuntu-latest
    permissions:
${over.permissions ?? "      contents: read\n      id-token: write\n      packages: write"}
    steps:
      - run: echo build
${over.extra ?? ""}`;

const writer = (text: string) =>
  permissionProblems({ [WRITER_FILE]: text }, true);

const writerBeside = (permissions: string) =>
  `  other:\n    runs-on: ubuntu-latest\n    permissions:\n${permissions}\n    steps:\n      - run: echo other\n`;

describe("permissionProblems: the agent-writer-image build job with workflow_dispatch alone", () => {
  it("accepts the build job holding id-token and packages write when workflow_dispatch is the only trigger", () => {
    expect(writer(writerImage())).toEqual([]);
  });

  it("accepts workflow_dispatch with inputs as the only trigger", () => {
    const on =
      "  workflow_dispatch:\n    inputs:\n      tag:\n        required: false";
    expect(writer(writerImage({ on }))).toEqual([]);
  });

  it("accepts the scopes written as one flow mapping", () => {
    const text = writerImage().replace(
      /    permissions:\n[^]*?    steps:/,
      "    permissions: { contents: read, id-token: write, packages: write }\n    steps:",
    );
    expect(writer(text)).toEqual([]);
  });

  it("accepts a read-only job beside the build job", () => {
    const extra = writerBeside("      contents: read");
    expect(writer(writerImage({ extra }))).toEqual([]);
  });

  it("accepts the build job with the flag off, as the line reader sees it", () => {
    expect(permissionProblems({ [WRITER_FILE]: writerImage() }, false)).toEqual(
      [],
    );
  });
});

describe("permissionProblems: the agent-writer-image build job is refused in any other file", () => {
  it.each([
    "agent-writer-image-copy.yml",
    "writer-image.yml",
    "agent-writer-image.yaml",
    "ci.yml",
  ])("refuses the same job name in %s", (file) => {
    const problems = permissionProblems({ [file]: writerImage() }, true);
    expect(problems).toContain(
      `${file}: job ${WRITER_JOB} requests id-token: write; ${SIGNERS}`,
    );
    expect(problems).toContain(
      `${file}: job ${WRITER_JOB} requests packages: write; ${SIGNERS}`,
    );
  });

  it("refuses the same job name in release.yaml, which names its own signers", () => {
    const text = writerImage().replace(
      "name: agent-writer-image",
      "name: release",
    );
    expect(permissionProblems({ "release.yaml": text }, true)).toEqual([
      `release.yaml: job ${WRITER_JOB} requests id-token: write; ${SIGNERS}`,
      `release.yaml: job ${WRITER_JOB} requests packages: write; ${SIGNERS}`,
    ]);
  });

  it("refuses the same job name in app-images.yml, whose only signer is the sign job", () => {
    const text = writerImage({ on: "  workflow_call:" });
    expect(permissionProblems({ "app-images.yml": text }, true)).toEqual([
      `app-images.yml: job ${WRITER_JOB} requests id-token: write; only the sign job of app-images.yml may sign or push, so drop it`,
      `app-images.yml: job ${WRITER_JOB} requests packages: write; only the sign job of app-images.yml may sign or push, so drop it`,
    ]);
  });
});

describe("permissionProblems: the agent-writer-image file grants signing scopes to the build job only", () => {
  it.each([
    ["sign", "sign"],
    ["publish", "publish"],
    ["a look-alike job name", "build-agent-writer-image-2"],
  ])("refuses both scopes on %s", (_form, job) => {
    expect(writer(writerImage({ job }))).toEqual([
      `${WRITER_FILE}: job ${job} requests id-token: write; ${WRITER_ONLY}`,
      `${WRITER_FILE}: job ${job} requests packages: write; ${WRITER_ONLY}`,
    ]);
  });

  it.each(["id-token", "packages"])(
    "refuses %s write on a second job, naming the build job",
    (scope) => {
      const extra = writerBeside(`      ${scope}: write`);
      expect(writer(writerImage({ extra }))).toEqual([
        `${WRITER_FILE}: job other requests ${scope}: write; ${WRITER_ONLY}`,
      ]);
    },
  );

  it("refuses a job with no permissions beside the build job", () => {
    const extra =
      "  other:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo other\n";
    expect(writer(writerImage({ extra }))).toEqual([
      `${WRITER_FILE}: job other needs explicit permissions; add \`permissions: {}\` or the read scopes it uses`,
    ]);
  });

  it("refuses a third write scope on the build job, as for any non-release workflow", () => {
    const permissions =
      "      contents: write\n      id-token: write\n      packages: write";
    expect(writer(writerImage({ permissions }))).toEqual([
      `${WRITER_FILE}: job ${WRITER_JOB} requests contents: write; only release.yaml may write, so drop it`,
    ]);
  });

  it.each(["attestations", "actions", "pull-requests"])(
    "refuses %s write on the build job",
    (scope) => {
      const permissions = `      id-token: write\n      packages: write\n      ${scope}: write`;
      expect(writer(writerImage({ permissions }))).toEqual([
        `${WRITER_FILE}: job ${WRITER_JOB} requests ${scope}: write; only release.yaml may write, so drop it`,
      ]);
    },
  );

  it("refuses a third write scope on a second job", () => {
    const extra = writerBeside("      contents: write");
    expect(writer(writerImage({ extra }))).toEqual([
      `${WRITER_FILE}: job other requests contents: write; only release.yaml may write, so drop it`,
    ]);
  });
});

describe("permissionProblems: the agent-writer-image build job refuses any other trigger", () => {
  it.each([
    [
      "push beside workflow_dispatch",
      "  push:\n    branches: [main]\n  workflow_dispatch:",
      "push, workflow_dispatch",
    ],
    [
      "workflow_call beside workflow_dispatch",
      "  workflow_dispatch:\n  workflow_call:",
      "workflow_dispatch, workflow_call",
    ],
    [
      "pull_request beside workflow_dispatch",
      "  pull_request:\n  workflow_dispatch:",
      "pull_request, workflow_dispatch",
    ],
    [
      "pull_request_target beside workflow_dispatch",
      "  workflow_dispatch:\n  pull_request_target:",
      "workflow_dispatch, pull_request_target",
    ],
    [
      "schedule beside workflow_dispatch",
      '  workflow_dispatch:\n  schedule:\n    - cron: "0 3 * * *"',
      "workflow_dispatch, schedule",
    ],
    ["push with no workflow_dispatch", "  push:", "push"],
    ["workflow_call alone", "  workflow_call:", "workflow_call"],
    [
      "workflow_run alone",
      "  workflow_run:\n    workflows: [ci]",
      "workflow_run",
    ],
  ])("refuses the build job with %s", (_form, on, runs) => {
    expect(writer(writerImage({ on }))).toEqual([
      `${WRITER_SOLE}, but ${WRITER_FILE} runs on ${runs}; keep only \`on: workflow_dispatch\``,
    ]);
  });

  it("refuses a one-line list that adds a trigger to workflow_dispatch", () => {
    const text = writerImage().replace(
      "on:\n  workflow_dispatch:",
      "on: [workflow_dispatch, push]",
    );
    expect(writer(text)).toEqual([
      `${WRITER_SOLE}, but ${WRITER_FILE} runs on workflow_dispatch, push; keep only \`on: workflow_dispatch\``,
    ]);
  });
});

describe("permissionProblems: the agent-writer-image on: value the guard cannot read whole", () => {
  it("refuses a wrapped flow list the guard cannot read whole", () => {
    const text = writerImage().replace(
      "on:\n  workflow_dispatch:",
      "on: [workflow_dispatch,\n  push]",
    );
    expect(writer(text)).toEqual([
      UNREADABLE(WRITER_FILE, "on: [workflow_dispatch,"),
    ]);
  });

  it("refuses a second on: key, which the reader would overwrite", () => {
    const text = writerImage().replace(
      "on:\n  workflow_dispatch:",
      "on:\n  workflow_dispatch:\non:\n  push:",
    );
    expect(writer(text)).toEqual([
      `${WRITER_FILE}: line 3: workflow YAML parse error: Map keys must be unique; fix the YAML so the whole workflow reads`,
    ]);
  });

  it("refuses a second on: key by the trigger of the key the reader keeps, with the flag off", () => {
    const text = writerImage().replace(
      "on:\n  workflow_dispatch:",
      "on:\n  workflow_dispatch:\non:\n  push:",
    );
    expect(permissionProblems({ [WRITER_FILE]: text }, false)).toEqual([
      `${WRITER_FILE}: line 3: workflow YAML parse error: Map keys must be unique; fix the YAML so the whole workflow reads`,
    ]);
  });
});

describe("workflowProblems: the agent-writer-image workflow before it exists on main", () => {
  const dir = "/repo/.github/workflows";

  it("passes a tree with no agent-writer-image.yml and no new problem", async () => {
    const fake = fakeFs();
    fake.readdir.mockResolvedValue(["app-images.yml"]);
    fake.readFile.mockResolvedValue(appImages());
    expect(await workflowProblems(port(fake), "/repo")).toEqual([]);
    expect(fake.readFile.mock.calls).toEqual([[`${dir}/app-images.yml`]]);
  });

  it("passes the workflow once its file is added, with the build job and workflow_dispatch", async () => {
    const fake = fakeFs();
    fake.readdir.mockResolvedValue([WRITER_FILE]);
    fake.readFile.mockResolvedValue(writerImage());
    expect(await workflowProblems(port(fake), "/repo")).toEqual([]);
  });

  it("refuses the workflow once its file is added with a push trigger", async () => {
    const fake = fakeFs();
    fake.readdir.mockResolvedValue([WRITER_FILE]);
    fake.readFile.mockResolvedValue(
      writerImage({ on: "  workflow_dispatch:\n  push:" }),
    );
    expect(await workflowProblems(port(fake), "/repo")).toEqual([
      `${WRITER_SOLE}, but ${WRITER_FILE} runs on workflow_dispatch, push; keep only \`on: workflow_dispatch\``,
    ]);
  });
});
