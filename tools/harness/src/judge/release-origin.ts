import type { ReleaseFacts } from "./release-proof.js";
import { ReleaseRefusal } from "./release-refusal.js";

const RELEASE_BRANCH = "release-please--branches--main";
const ACTIONS_BOT = "github-actions[bot]";
const MANIFEST_FILE = ".release-please-manifest.json";
const CHANGELOG_FILE = "CHANGELOG.md";

function provePull({ repo, pull }: ReleaseFacts): void {
  ReleaseRefusal.unless(
    pull.base === "main",
    1,
    `the base is "${pull.base}", not main`,
  );
  ReleaseRefusal.unless(
    pull.headRef === RELEASE_BRANCH && pull.headRepo === repo,
    1,
    `the head is "${pull.headRef}" in ${pull.headRepo}, not "${RELEASE_BRANCH}" in ${repo}`,
  );
  ReleaseRefusal.unless(
    pull.author.login === ACTIONS_BOT && pull.author.type === "Bot",
    1,
    `the author is "${pull.author.login}", not the GitHub Actions app`,
  );
}

function proveCommit({ head, ahead, parentOnMain }: ReleaseFacts): void {
  ReleaseRefusal.unless(
    ahead.total === 1 && ahead.commits[0] === head.sha,
    2,
    `the head has ${ahead.total} commits that are not on main, not one`,
  );
  ReleaseRefusal.unless(
    head.parents.length === 1,
    2,
    `the head commit has ${head.parents.length} parents, not one`,
  );
  ReleaseRefusal.unless(
    parentOnMain,
    2,
    `the parent ${head.parents[0]} of the head commit is not on main`,
  );
  for (const role of ["author", "committer"] as const) {
    ReleaseRefusal.unless(
      head[role] === ACTIONS_BOT,
      2,
      `the head commit ${role} is "${head[role]}", not "${ACTIONS_BOT}"`,
    );
  }
  ReleaseRefusal.unless(
    head.verified,
    2,
    "GitHub reports no valid signature on the head commit",
  );
}

function proveFiles({ head, atParent, atMain }: ReleaseFacts): void {
  const paths = [MANIFEST_FILE, CHANGELOG_FILE];
  const changed = head.files.map(({ path }) => path);
  ReleaseRefusal.unless(
    changed.length === paths.length &&
      paths.every((path) => changed.includes(path)),
    3,
    `the head commit changes ${changed.join(", ")}, not only ${paths.join(" and ")}`,
  );
  for (const { path, status, mode } of head.files) {
    ReleaseRefusal.unless(
      status === "modified",
      3,
      `${path} has the status "${status}", not "modified"`,
    );
    ReleaseRefusal.unless(
      mode === "100644",
      3,
      `${path} has the mode ${mode}, not 100644`,
    );
  }
  for (const [side, path] of [
    ["manifest", MANIFEST_FILE],
    ["changelog", CHANGELOG_FILE],
  ] as const) {
    ReleaseRefusal.unless(
      atParent[side] === atMain[side],
      4,
      `${path} differs between the parent of the head commit and main`,
    );
  }
}

export function proveOrigin(facts: ReleaseFacts): void {
  provePull(facts);
  proveCommit(facts);
  proveFiles(facts);
}
