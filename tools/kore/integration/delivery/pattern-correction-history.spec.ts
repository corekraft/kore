import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { PATTERN_CORRECTIONS } from "../../src/delivery/index.js";

const repository = fileURLToPath(new URL("../../../../", import.meta.url));

function namesCommit(sha: string): boolean {
  const result = spawnSync(
    "git",
    ["-C", repository, "cat-file", "-e", `${sha}^{commit}`],
    { stdio: "ignore" },
  );
  return result.status === 0;
}

test.each(PATTERN_CORRECTIONS)(
  "the correction of $sha names a commit of this repository",
  ({ sha }) => {
    expect(namesCommit(sha)).toBe(true);
  },
);

test("a sha that this repository does not hold names no commit", () => {
  expect(namesCommit("0".repeat(40))).toBe(false);
});
