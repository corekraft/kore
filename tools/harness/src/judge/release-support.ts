import type { ReleaseFacts } from "./release-proof.js";
import { ReleaseRefusal } from "./release-refusal.js";

export const REPO = "corekraft/kore";
export const URL = `https://github.com/${REPO}`;
export const BASE_SHA = "b".repeat(40);
export const P_SHA = "a1b2c3d4".padEnd(40, "0");
export const H_SHA = "c".repeat(40);
export const HEAD_SHA = "d".repeat(40);
export const BOT = "github-actions[bot]";
export const HEADER = ":robot: I have created a release *beep* *boop*";
export const FOOTER =
  "This PR was generated with [Release Please](https://github.com/googleapis/release-please). See [documentation](https://github.com/googleapis/release-please#release-please).";

export const SECTIONS = [
  { type: "feat", section: "Features" },
  { type: "fix", section: "Bug fixes" },
  { type: "perf", section: "Performance" },
  { type: "refactor", section: "Refactoring" },
  { type: "docs", section: "Documentation" },
  { type: "chore", section: "Chores", hidden: true },
];

export const CONFIG = {
  $schema: "https://example.com/config.json",
  "release-type": "simple",
  "include-component-in-tag": false,
  "include-v-in-tag": true,
  "bump-minor-pre-major": true,
  "bump-patch-for-minor-pre-major": false,
  "changelog-sections": SECTIONS,
  packages: { ".": { "initial-version": "0.1.0" } },
};

export const commit = (sha: string, message: string) => ({
  sha: sha.padEnd(40, "0"),
  message,
});

export const bulletOf = (sha: string, text: string): string =>
  `* ${text} ([${sha.slice(0, 7)}](${URL}/commit/${sha}))`;

export const FEAT = commit(P_SHA, "feat(canary): add a log reader (#2)");
export const CHORE = commit(H_SHA, "chore: tidy (#3)");

export const FEAT_BULLET = bulletOf(
  P_SHA,
  `**canary:** add a log reader ([#2](${URL}/issues/2))`,
);

export const HEADING = `## [0.52.0](${URL}/compare/v0.51.0...v0.52.0) (2026-12-07)`;

export const sectionOf = (...blocks: string[]): string =>
  [HEADING, "", "", ...blocks].join("\n");

export const SECTION = sectionOf("### Features", "", FEAT_BULLET);

const OLDER = "## [0.51.0](old) (2026-12-06)\n\n* x\n";

export const OLD_CHANGELOG = `# Changelog\n\n${OLDER}`;

export const changelogWith = (section: string): string =>
  `# Changelog\n\n${section}\n\n${OLDER}`;

export const bodyOf = (
  section: string,
  footer = FOOTER,
  header = HEADER,
): string => `${header}\n---\n\n\n${section}\n\n---\n${footer}`;

export const manifest = (version: string): string =>
  `{\n  ".": "${version}"\n}\n`;

export const MANIFEST_FILE = ".release-please-manifest.json";

export function facts(overrides: Partial<ReleaseFacts> = {}): ReleaseFacts {
  const before = { manifest: manifest("0.51.0"), changelog: OLD_CHANGELOG };
  return {
    repo: REPO,
    pull: {
      state: "open",
      merged: false,
      base: "main",
      headRef: "release-please--branches--main",
      headRepo: REPO,
      author: { login: BOT, type: "Bot" },
      title: "chore(main): release 0.52.0",
      body: bodyOf(SECTION),
    },
    head: {
      sha: HEAD_SHA,
      parents: [P_SHA],
      author: BOT,
      committer: "web-flow",
      message: "chore(main): release 0.52.0",
      verified: true,
      committedAt: "2026-12-07T22:22:31Z",
      files: [
        { path: MANIFEST_FILE, status: "modified", mode: "100644" },
        { path: "CHANGELOG.md", status: "modified", mode: "100644" },
      ],
    },
    ahead: { total: 1, commits: [HEAD_SHA] },
    parentOnMain: true,
    headMoves: [BOT],
    atParent: before,
    atMain: before,
    atHead: {
      manifest: manifest("0.52.0"),
      changelog: changelogWith(SECTION),
    },
    config: JSON.stringify(CONFIG),
    releaseBase: BASE_SHA,
    tag: BASE_SHA,
    range: { total: 2, commits: [CHORE, FEAT] },
    ...overrides,
  };
}

export function refusalOf(
  prove: () => unknown,
): { rule: number; reason: string } | undefined {
  try {
    prove();
    return undefined;
  } catch (error) {
    if (error instanceof ReleaseRefusal) {
      return { rule: error.rule, reason: error.message };
    }
    throw error;
  }
}
