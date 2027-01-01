import { describe, expect, it } from "vitest";
import {
  CALLED_APP_IMAGES,
  SIGNERS,
  UNREADABLE,
  imagesCaller,
} from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

const AGENT_RUNTIME = "agent-runtime-images.yml";
const LANES = "lanes-images.yml";
const CALLERS = [AGENT_RUNTIME, LANES] as const;

const caller = (file: string, text: string) =>
  permissionProblems({ [file]: text }, true);

const TRIGGER = (file: string, runs: string) =>
  `${file}: must run only on a push to main, so no pull request, fork or workflow_run can reach its signing job; it runs on ${runs}; keep only \`on:\` with \`push:\` and \`branches: [main]\``;
const BRANCH = (file: string) =>
  `${file}: push must name only main; write \`branches: [main]\` on one line under push`;
const USES = (file: string, got: string) =>
  `${file}: job images may sign or push only when it calls ${CALLED_APP_IMAGES} pinned by a full 40-hex commit SHA, as \`uses: ${CALLED_APP_IMAGES}@<40-hex commit>\`; it calls ${got}`;
const OTHER_JOB = (file: string, job: string, scope: string) =>
  `${file}: job ${job} requests ${scope}: write; only the images job of ${file} may write, so drop it`;

describe.each(CALLERS)("permissionProblems: the images job of %s", (file) => {
  it("accepts the job that calls app-images.yml at a full commit SHA on push to main", () => {
    expect(caller(file, imagesCaller())).toEqual([]);
  });

  it("accepts a read-only job beside the images job", () => {
    const extra =
      "  lint:\n    runs-on: ubuntu-latest\n    permissions: {}\n    steps:\n      - run: echo lint\n";
    expect(caller(file, imagesCaller({ extra }))).toEqual([]);
  });

  it.each([
    ["a branch", "main"],
    ["a tag", "v1.2.3"],
    ["a short ref", "e2f6bc2"],
  ])("refuses a call pinned to %s", (_form, ref) => {
    const uses = `${CALLED_APP_IMAGES}@${ref}`;
    expect(caller(file, imagesCaller({ uses }))).toEqual([USES(file, uses)]);
  });

  it("refuses a call to a reusable workflow of another repository, even at a full SHA", () => {
    const uses =
      "someone/else/.github/workflows/app-images.yml@b0cf702dce033b19dff40c4dfa73359fc1606c2c";
    expect(caller(file, imagesCaller({ uses }))).toEqual([USES(file, uses)]);
  });

  it("refuses a local path call, which takes no commit", () => {
    const uses = "./.github/workflows/app-images.yml";
    expect(caller(file, imagesCaller({ uses }))).toEqual([USES(file, uses)]);
  });

  it("refuses an images job that calls no reusable workflow", () => {
    const text = imagesCaller().replace(
      /    uses: .*\n/,
      "    runs-on: ubuntu-latest\n",
    );
    expect(caller(file, text)).toEqual([USES(file, "no reusable workflow")]);
  });
});

describe.each(CALLERS)("permissionProblems: the triggers of %s", (file) => {
  it.each([
    ["pull_request", "  pull_request:\n    branches: [main]", "pull_request"],
    [
      "pull_request_target",
      "  pull_request_target:\n    branches: [main]",
      "pull_request_target",
    ],
    ["workflow_run", "  workflow_run:\n    workflows: [ci]", "workflow_run"],
    [
      "workflow_dispatch beside push",
      "  push:\n    branches: [main]\n  workflow_dispatch:",
      "push, workflow_dispatch",
    ],
  ])("refuses a caller that runs on %s", (_form, on, runs) => {
    expect(caller(file, imagesCaller({ on }))).toEqual([TRIGGER(file, runs)]);
  });

  it.each([
    ["one other branch", "  push:\n    branches: [release]"],
    ["no branch filter", "  push:"],
  ])("refuses a push with %s", (_form, on) => {
    expect(caller(file, imagesCaller({ on }))).toEqual([BRANCH(file)]);
  });

  it("accepts a push with a block list of branches that names only main", () => {
    const on = "  push:\n    branches:\n      - main";
    expect(caller(file, imagesCaller({ on }))).toEqual([]);
  });

  it("refuses a bare trigger line with no key, which the reader cannot read", () => {
    expect(caller(file, imagesCaller({ on: "  push" }))).toEqual([
      UNREADABLE(file, "push"),
    ]);
  });
});

const PUSH_KEY = (file: string, key: string) =>
  `${file}: push has ${key}, which lets a run that is not a push to main reach the signing job; remove the ${key} key, and keep only \`branches: [main]\` under push`;

describe.each(CALLERS)("permissionProblems: the push keys of %s", (file) => {
  it.each(["tags", "tags-ignore", "branches-ignore"])(
    "refuses a push with a %s key beside branches main, since a tag push could sign",
    (key) => {
      const on = `  push:\n    branches: [main]\n    ${key}: [v1]`;
      expect(caller(file, imagesCaller({ on }))).toEqual([PUSH_KEY(file, key)]);
    },
  );

  it.each(["paths", "paths-ignore"])(
    "accepts a push with a %s key beside branches main",
    (key) => {
      const on = `  push:\n    branches: [main]\n    ${key}: [apps/x]`;
      expect(caller(file, imagesCaller({ on }))).toEqual([]);
    },
  );
});

describe.each(CALLERS)("permissionProblems: the scopes of %s", (file) => {
  it.each(["id-token", "packages"])(
    "refuses %s write on a second job, naming the images job",
    (scope) => {
      const extra = `  build:\n    runs-on: ubuntu-latest\n    permissions:\n      ${scope}: write\n    steps:\n      - run: echo build\n`;
      expect(caller(file, imagesCaller({ extra }))).toEqual([
        OTHER_JOB(file, "build", scope),
      ]);
    },
  );

  it("refuses a signing job under another name, since only the images job may sign", () => {
    const text = imagesCaller().replace("  images:\n", "  publish:\n");
    expect(caller(file, text)).toEqual([
      OTHER_JOB(file, "publish", "id-token"),
      OTHER_JOB(file, "publish", "packages"),
    ]);
  });

  it("refuses a write scope other than the two signing scopes on the images job", () => {
    const text = imagesCaller().replace(
      "      contents: read\n      id-token: write\n      packages: write\n",
      "      contents: write\n      id-token: write\n      packages: write\n",
    );
    expect(caller(file, text)).toEqual([
      `${file}: job images requests contents: write; it may request only id-token: write and packages: write, so drop the rest`,
    ]);
  });
});

describe("permissionProblems: the two caller files are named exactly", () => {
  it.each([
    "agent-runtime-images-copy.yml",
    "lanes-images.yaml",
    "my-lanes-images.yml",
  ])("refuses the same signing images job in %s", (file) => {
    expect(caller(file, imagesCaller())).toEqual([
      `${file}: job images requests id-token: write; ${SIGNERS}`,
      `${file}: job images requests packages: write; ${SIGNERS}`,
    ]);
  });

  it("accepts images.yml beside both caller files, each with its own images job", () => {
    expect(
      permissionProblems(
        {
          "images.yml": imagesCaller(),
          [AGENT_RUNTIME]: imagesCaller(),
          [LANES]: imagesCaller(),
        },
        true,
      ),
    ).toEqual([]);
  });
});
