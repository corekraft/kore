import type { FakeResponse } from "../../src/testing/index.js";
import { passing, REPO, RUN_URL, scenario, HEAD_SHA } from "./judge-support.js";

export const LABEL = "autorelease: pending";
export const PULL = `repos/${REPO}/pulls/42`;

const R = `repos/${REPO}`;
const OVERLAY = "/repo/infra/environments/local/environment.yaml";
const BOT = "github-actions[bot]";
const BASE = "b".repeat(40);
const PARENT = "a1b2c3d4".padEnd(40, "0");
const MAIN = "c".repeat(40);
const URL = `https://github.com/${REPO}`;
const MANIFEST = ".release-please-manifest.json";
const TITLE = "chore(main): release 0.52.0";

const FOOTER =
  "This PR was generated with [Release Please](https://github.com/googleapis/release-please). See [documentation](https://github.com/googleapis/release-please#release-please).\n\nSafety pattern: no-behaviour-change";
const SECTION = [
  `## [0.52.0](${URL}/compare/v0.51.0...v0.52.0) (2026-12-07)`,
  "",
  "",
  "### Features",
  "",
  `* **canary:** add a log reader ([#2](${URL}/issues/2)) ([${PARENT.slice(0, 7)}](${URL}/commit/${PARENT}))`,
].join("\n");
const BODY = `:robot: I have created a release *beep* *boop*\n---\n\n\n${SECTION}\n\n---\n${FOOTER}`;
const OLDER = "## [0.51.0](old) (2026-12-06)\n\n* x\n";
const CONFIG = JSON.stringify({
  "release-type": "simple",
  "bump-minor-pre-major": true,
  "changelog-sections": [{ type: "feat", section: "Features" }],
  "pull-request-footer": FOOTER,
  packages: { ".": {} },
});

const manifest = (version: string) => `{\n  ".": "${version}"\n}\n`;

const diffOf = (path: string) =>
  [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    "@@ -1 +1 @@",
    "-0.51.0",
    "+0.52.0",
  ].join("\n");

const onGitHub = () => ({
  title: TITLE,
  merged: false,
  labels: [LABEL],
  atMerge: () => {},
});

type GitHub = ReturnType<typeof onGitHub>;

const answer = (path: string, stdout: () => string, jq = ""): FakeResponse => ({
  match: (command, args) =>
    command === "gh" && args.includes(path) && (args.at(-1) ?? "").includes(jq),
  result: {
    get stdout() {
      return stdout();
    },
  },
});

const text = (path: string, value: string) => answer(path, () => value);
const json = (path: string, value: unknown) =>
  text(path, JSON.stringify(value));
const file = (name: string, sha: string, value: string) =>
  text(`${R}/contents/${name}?ref=${sha}`, value);

const releaseFiles = (sha: string, version: string, changelog: string) => [
  file(MANIFEST, sha, manifest(version)),
  file("CHANGELOG.md", sha, changelog),
];

const writes = (state: GitHub): FakeResponse => ({
  match: (command, args) => {
    if (command === "gh" && args[1] === "edit") {
      state.labels = args.includes("--add-label") ? [LABEL] : [];
    }
    if (command === "gh" && args[1] === "merge") {
      state.merged = true;
      state.atMerge();
    }
    return false;
  },
  result: {},
});

const pullAnswers = (state: GitHub): FakeResponse[] => [
  answer(
    PULL,
    () =>
      JSON.stringify({
        headRef: "release-please--branches--main",
        headRepo: REPO,
        merged: state.merged,
        labels: state.labels,
      }),
    "labels",
  ),
  answer(PULL, () =>
    JSON.stringify({
      title: state.title,
      body: BODY,
      state: state.merged ? "closed" : "open",
      merged: state.merged,
      mergeCommit: "squashed",
      base: "main",
      headRef: "release-please--branches--main",
      headRepo: REPO,
      headSha: HEAD_SHA,
      author: { login: BOT, type: "Bot" },
    }),
  ),
];

function commitAnswers(): FakeResponse[] {
  const changed = [MANIFEST, "CHANGELOG.md"];
  return [
    json(`${R}/commits/${HEAD_SHA}`, {
      sha: HEAD_SHA,
      parents: [PARENT],
      author: BOT,
      committer: "web-flow",
      message: TITLE,
      verified: true,
      committedAt: "2026-12-07T22:22:31Z",
      files: changed.map((path) => ({ path, status: "modified" })),
    }),
    json(
      `${R}/git/trees/${HEAD_SHA}`,
      changed.map((path) => ({ path, mode: "100644" })),
    ),
    json(
      `${R}/activity?ref=refs/heads/release-please--branches--main&direction=desc&per_page=100`,
      { after: HEAD_SHA, actor: BOT },
    ),
    json(`${R}/compare/${MAIN}...${HEAD_SHA}?per_page=2`, {
      total: 1,
      commits: [HEAD_SHA],
    }),
    text(`${R}/compare/${PARENT}...${MAIN}?per_page=1`, "ahead"),
    text(`${R}/git/ref/heads/main`, MAIN),
    text(`${R}/commits/squashed`, MAIN),
  ];
}

function historyAnswers(): FakeResponse[] {
  const before = `# Changelog\n\n${OLDER}`;
  return [
    ...releaseFiles(PARENT, "0.51.0", before),
    ...releaseFiles(MAIN, "0.51.0", before),
    ...releaseFiles(
      HEAD_SHA,
      "0.52.0",
      `# Changelog\n\n${SECTION}\n\n${OLDER}`,
    ),
    file("release-please-config.json", MAIN, CONFIG),
    json(`${R}/commits?sha=${MAIN}&path=${MANIFEST}&per_page=30`, [
      { sha: BASE, parent: "older" },
    ]),
    file(MANIFEST, BASE, manifest("0.51.0")),
    file(MANIFEST, "older", manifest("0.50.0")),
    json(`${R}/git/matching-refs/tags/v0.51.0`, [
      { ref: "refs/tags/v0.51.0", sha: BASE, type: "commit" },
    ]),
    json(`${R}/compare/${BASE}...${MAIN}?per_page=100&page=1`, {
      total: 1,
      commits: [
        { sha: PARENT, message: "feat(canary): add a log reader (#2)" },
      ],
    }),
    json(
      `${R}/actions/workflows/release.yaml/runs?branch=main&per_page=100`,
      [],
    ),
  ];
}

export function releaseScenario({ flag }: { flag: boolean }) {
  const state = onGitHub();
  const h = scenario({
    body: BODY,
    diff: [diffOf(MANIFEST), diffOf("CHANGELOG.md")].join("\n"),
    rollup: [
      ...passing,
      {
        name: "integration",
        status: "COMPLETED",
        conclusion: "SUCCESS",
        detailsUrl: RUN_URL,
      },
    ],
    files: {
      [OVERLAY]: JSON.stringify({ features: { "judge-release-proof": flag } }),
    },
    first: [
      writes(state),
      ...pullAnswers(state),
      ...commitAnswers(),
      ...historyAnswers(),
    ],
  });
  return { h, state };
}
