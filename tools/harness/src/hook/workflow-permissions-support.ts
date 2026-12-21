import { vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";

export const ISSUE_GATE =
  "always() && (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && github.ref == 'refs/heads/main'";

export const TOP_READ = "permissions:\n  contents: read";

export const release = (
  over: { ifRelease?: string; extra?: string } = {},
) => `name: release
on:
  push:
    tags: ["v[0-9]+.[0-9]+.[0-9]+"]
  workflow_dispatch:
permissions:
  contents: read
jobs:
  release:
    if: ${over.ifRelease ?? "github.ref_type == 'tag'"}
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
      id-token: write
    steps:
      - run: echo sign
  extra:
    runs-on: ubuntu-latest
    ${over.extra ?? "permissions:\n      contents: read"}
    steps:
      - run: echo hi
`;

export const signerJob = (name: string, ifLine: string | null) => `name: release
on:
  push:
    tags: ["v[0-9]+.[0-9]+.[0-9]+"]
  workflow_dispatch:
permissions:
  contents: read
jobs:
  release:
    if: github.ref_type == 'tag'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
      id-token: write
    steps:
      - run: echo sign
  ${name}:
${ifLine === null ? "" : `    ${ifLine}\n`}    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
      packages: write
    steps:
      - run: echo sign
`;

export const readonly = (name: string) => ({
  [name]: `name: x
on:
  pull_request:
${TOP_READ}
jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - run: echo hi
`,
});

export const nightlyJob = (
  body: string,
  options: { top?: string; name?: string } = {},
) => `name: nightly
on:
  schedule:
    - cron: "17 3 * * *"
${options.top ?? TOP_READ}
jobs:
  ${options.name ?? "failure-issue"}:
${body}    steps:
      - run: echo report
`;

export const sound = (
  over: { needs?: string; gate?: string; permissions?: string } = {},
) =>
  [
    `    needs: ${over.needs ?? "[integration, live]"}`,
    `    if: ${over.gate ?? ISSUE_GATE}`,
    "    runs-on: ubuntu-latest",
    over.permissions ??
      "    permissions:\n      issues: write\n      actions: read\n      contents: read",
    "",
  ].join("\n");

export const issueJob = (
  over: {
    name?: string;
    needs?: string | null;
    gate?: string | null;
    permissions?: string;
  } = {},
) =>
  nightlyJob(
    [
      `    ${over.needs === null ? "" : `needs: ${over.needs ?? "[integration, live]"}`}`,
      `    ${over.gate === null ? "" : `if: ${over.gate ?? ISSUE_GATE}`}`,
      "    runs-on: ubuntu-latest",
      "    permissions:",
      over.permissions ??
        "      issues: write\n      actions: read\n      contents: read",
    ].join("\n") + "\n",
    over.name === undefined ? {} : { name: over.name },
  );

export const appImages = (
  over: {
    on?: string;
    job?: string;
    permissions?: string;
    extra?: string;
  } = {},
) => `name: app-images
on:
${over.on ?? "  workflow_call:"}
permissions: {}
jobs:
  ${over.job ?? "sign"}:
    runs-on: ubuntu-latest
    permissions:
${over.permissions ?? "      contents: read\n      id-token: write\n      packages: write"}
    steps:
      - run: echo sign
${over.extra ?? ""}`;

export const CALLED_APP_IMAGES =
  "corekraft/kore/.github/workflows/app-images.yml";
export const PINNED_SHA = "35f131b583f2e56a8e4cadf513b914981a5ff696";

export const imagesCaller = (
  over: { on?: string; uses?: string; extra?: string } = {},
) => `name: images
on:
${over.on ?? "  push:\n    branches: [main]"}
permissions: {}
jobs:
  read-flag:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - run: echo flag
  images:
    needs: read-flag
    if: needs.read-flag.outputs.enabled == 'true'
    uses: ${over.uses ?? `${CALLED_APP_IMAGES}@${PINNED_SHA}`}
    with:
      images-folder: apps/undercurrent
      image-namespace: corekraft/undercurrent
    permissions:
      contents: read
      id-token: write
      packages: write
${over.extra ?? ""}`;

export const CI_ID_TOKEN = `on:
  pull_request:
permissions: {}
jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      id-token: write
    steps:
      - run: echo hi
`;

export const PUBLISH_PACKAGES = `on:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  push:
    runs-on: ubuntu-latest
    permissions:
      packages: write
    steps:
      - run: echo hi
`;

export const DOCS_WRITE_ALL = `on:
  push:
permissions: write-all
jobs:
  a:
    runs-on: ubuntu-latest
    permissions: { contents: write }
    steps:
      - run: echo hi
`;

export const TOP_BAD =
  "nightly.yml: top-level permissions must be present and read-only; add `permissions: {}` or `contents: read`";
export const SIGNERS =
  "only the release, mirror, charts and charts-main jobs of release.yaml may sign or push, so drop it";
export const UNREADABLE = (file: string, line: string) =>
  `${file}: on: value cannot be read whole: "${line}"; write the triggers on one line as a flow list of bare names, such as \`on: [workflow_call]\`, or as a block mapping with one trigger per key`;
export const WANT = "issues: write, actions: read, contents: read";
export const notExact = (got: string) =>
  `nightly.yml: job failure-issue requests ${got}; it must request exactly ${WANT}, so drop the rest`;

export function fakeFs() {
  return {
    readdir: vi.fn<FileSystem["readdir"]>(),
    readFile: vi.fn<FileSystem["readFile"]>(),
    exists: vi.fn<FileSystem["exists"]>().mockResolvedValue(false),
  };
}

export function port(fake: ReturnType<typeof fakeFs>): FileSystem {
  const used: Pick<FileSystem, "readdir" | "readFile" | "exists"> = fake;
  return used as FileSystem;
}

export const PARSE_SAMPLE = `name: x # the workflow
on:
  push:
    branches: [main]
permissions: {}
jobs:
  # a comment line
  build:
    run: |
      echo hi
    steps:
      - run: echo
`;
