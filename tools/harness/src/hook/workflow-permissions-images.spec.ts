import { describe, expect, it } from "vitest";
import {
  CALLED_APP_IMAGES,
  PINNED_SHA,
  UNREADABLE,
  imagesCaller,
} from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

const images = (text: string) =>
  permissionProblems({ "images.yml": text }, true);

const TRIGGER = (on: string) =>
  `images.yml: must run only on a push to main, so no pull request, fork or workflow_run can reach its signing job; it runs on ${on}; keep only \`on:\` with \`push:\` and \`branches: [main]\``;
const BRANCH =
  "images.yml: push must name only main; write `branches: [main]` on one line under push";
const USES = (got: string) =>
  `images.yml: job images may sign or push only when it calls corekraft/kore/.github/workflows/app-images.yml pinned by a full 40-hex commit SHA, as \`uses: corekraft/kore/.github/workflows/app-images.yml@<40-hex commit>\`; it calls ${got}`;
const OTHER_JOB = (job: string, scope: string) =>
  `images.yml: job ${job} requests ${scope}: write; only the images job of images.yml may write, so drop it`;

describe("permissionProblems: the images caller", () => {
  it("accepts the caller that calls app-images.yml at a full commit SHA on push to main", () => {
    expect(images(imagesCaller())).toEqual([]);
  });

  it("accepts a read-only job beside the images job", () => {
    const extra =
      "  lint:\n    runs-on: ubuntu-latest\n    permissions: {}\n    steps:\n      - run: echo lint\n";
    expect(images(imagesCaller({ extra }))).toEqual([]);
  });
});

describe("permissionProblems: the images job calls app-images.yml only by a full commit SHA", () => {
  it.each([
    ["a branch", "main"],
    ["a tag", "v1.2.3"],
    ["a short ref", "e2f6bc2"],
  ])("refuses a call pinned to %s", (_form, ref) => {
    const uses = `${CALLED_APP_IMAGES}@${ref}`;
    expect(images(imagesCaller({ uses }))).toEqual([USES(uses)]);
  });

  it("refuses a call to a reusable workflow of another repository, even at a full SHA", () => {
    const uses = `someone/else/.github/workflows/app-images.yml@${PINNED_SHA}`;
    expect(images(imagesCaller({ uses }))).toEqual([USES(uses)]);
  });

  it("refuses a local path call, which takes no commit", () => {
    const uses = "./.github/workflows/app-images.yml";
    expect(images(imagesCaller({ uses }))).toEqual([USES(uses)]);
  });

  it("refuses an images job that calls no reusable workflow", () => {
    const text = imagesCaller().replace(
      `    uses: ${CALLED_APP_IMAGES}@${PINNED_SHA}\n`,
      "    runs-on: ubuntu-latest\n",
    );
    expect(images(text)).toEqual([USES("no reusable workflow")]);
  });
});

describe("permissionProblems: the images caller runs only on a push to main", () => {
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
    expect(images(imagesCaller({ on }))).toEqual([TRIGGER(runs)]);
  });

  it.each([
    ["one other branch", "  push:\n    branches: [release]"],
    ["no branch filter", "  push:"],
  ])("refuses a push with %s", (_form, on) => {
    expect(images(imagesCaller({ on }))).toEqual([BRANCH]);
  });

  it("accepts a push with a block list of branches that names only main", () => {
    const on = "  push:\n    branches:\n      - main";
    expect(images(imagesCaller({ on }))).toEqual([]);
  });

  it("refuses a bare trigger line with no key, which the reader cannot read", () => {
    expect(images(imagesCaller({ on: "  push" }))).toEqual([
      UNREADABLE("images.yml", "push"),
    ]);
  });
});

describe("permissionProblems: only the images job of images.yml may sign or push", () => {
  it("refuses signing scopes on any other job of images.yml", () => {
    const extra =
      "  other:\n    runs-on: ubuntu-latest\n    permissions:\n      id-token: write\n      packages: write\n    steps:\n      - run: echo hi\n";
    expect(images(imagesCaller({ extra }))).toEqual([
      OTHER_JOB("other", "id-token"),
      OTHER_JOB("other", "packages"),
    ]);
  });

  it("keeps refusing a job named images in release.yaml, because only its own jobs may sign there", () => {
    const text = `name: release
on:
  push:
    tags: ["v[0-9]+.[0-9]+.[0-9]+"]
permissions:
  contents: read
jobs:
  images:
    if: github.ref_type == 'tag'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    steps:
      - run: echo hi
`;
    expect(permissionProblems({ "release.yaml": text }, true)).toEqual([
      "release.yaml: job images requests id-token: write; only the release, mirror, charts and charts-main jobs of release.yaml may sign or push, so drop it",
    ]);
  });

  it("refuses a write scope other than the two signing scopes on the images job", () => {
    expect(
      images(
        imagesCaller().replace(
          "      contents: read\n      id-token: write\n      packages: write\n",
          "      contents: write\n      id-token: write\n      packages: write\n",
        ),
      ),
    ).toEqual([
      "images.yml: job images requests contents: write; it may request only id-token: write and packages: write, so drop the rest",
    ]);
  });
});

const PUSH_KEY = (key: string) =>
  `images.yml: push has ${key}, which lets a run that is not a push to main reach the signing job; remove the ${key} key, and keep only \`branches: [main]\` under push`;

describe("permissionProblems: the push keys of images.yml", () => {
  it.each(["tags", "tags-ignore", "branches-ignore"])(
    "refuses a push with a %s key beside branches main, since a tag push could sign",
    (key) => {
      const on = `  push:\n    branches: [main]\n    ${key}: [v1]`;
      expect(images(imagesCaller({ on }))).toEqual([PUSH_KEY(key)]);
    },
  );

  it.each(["paths", "paths-ignore"])(
    "accepts a push with a %s key beside branches main",
    (key) => {
      const on = `  push:\n    branches: [main]\n    ${key}: [apps/x]`;
      expect(images(imagesCaller({ on }))).toEqual([]);
    },
  );

  it("refuses a tags key that follows a list with dashes level with its key", () => {
    const on =
      '  push:\n    branches: [main]\n    paths:\n    - "apps/x/**"\n    tags:\n    - v1';
    expect(images(imagesCaller({ on }))).toEqual([PUSH_KEY("tags")]);
  });

  it("refuses a tags key written as an explicit key mapping", () => {
    const on = "  push:\n    branches: [main]\n    ? tags\n    : [v1]";
    expect(images(imagesCaller({ on }))).toEqual([PUSH_KEY("tags")]);
  });
});

describe("permissionProblems: quoted strings in images.yml", () => {
  it("refuses a branch written as a multi-line quoted string that contains a branches line", () => {
    const on =
      '  push:\n    branches: "release\n      branches: [main]\n      "';
    expect(images(imagesCaller({ on }))).toEqual([BRANCH]);
  });

  it("refuses a job whose multi-line quoted string looks like a pinned uses line", () => {
    const text = imagesCaller().replace(
      `    uses: ${CALLED_APP_IMAGES}@${PINNED_SHA}\n`,
      `    description: "build\n      uses: ${CALLED_APP_IMAGES}@${PINNED_SHA}\n      "\n`,
    );
    expect(images(text)).toEqual([USES("no reusable workflow")]);
  });
});
