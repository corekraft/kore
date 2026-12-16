import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gitLogAt, sinceDate } from "../src/cockpit/index.js";
import { cleanGitEnv } from "../src/testing/index.js";

const OVERLAY = "infra/environments/nonprod/environment.yaml";

function overlay(flags: Record<string, boolean>): string {
  const lines = Object.entries(flags).map(
    ([name, on]) => `      "${name}": ${on}`,
  );
  return `  "features":\n    {\n${lines.join(",\n")}\n    }\n`;
}

function git(root: string, args: string[], date?: string): void {
  execFileSync(
    "git",
    [
      "-C",
      root,
      "-c",
      "user.name=fixture",
      "-c",
      "user.email=fixture@example.invalid",
      ...args,
    ],
    {
      env: {
        ...cleanGitEnv(),
        ...(date === undefined
          ? {}
          : { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }),
      },
    },
  );
}

async function commitOverlay(
  root: string,
  flags: Record<string, boolean>,
  date: string,
): Promise<void> {
  await mkdir(join(root, "infra/environments/nonprod"), { recursive: true });
  await writeFile(join(root, OVERLAY), overlay(flags));
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", `set flags at ${date}`], date);
}

describe("sinceDate on a fixture repository", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "since-date-"));
    git(root, ["init", "-q"]);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("gives the date of the commit that turned each flag on, not a later unrelated change", async () => {
    await commitOverlay(
      root,
      { "app-delivery": false, "canary-prober": false },
      "2026-03-01T09:00:00Z",
    );
    await commitOverlay(
      root,
      { "app-delivery": true, "canary-prober": false },
      "2026-04-10T09:00:00Z",
    );
    await commitOverlay(
      root,
      { "app-delivery": true, "canary-prober": true },
      "2026-05-02T09:00:00Z",
    );

    expect(sinceDate("app-delivery", "nonprod", gitLogAt(root))).toBe(
      "2026-04-10T09:00:00Z",
    );
    expect(sinceDate("canary-prober", "nonprod", gitLogAt(root))).toBe(
      "2026-05-02T09:00:00Z",
    );
  });

  it("gives null for a flag that was turned on and then turned off again", async () => {
    await commitOverlay(
      root,
      { "app-delivery": false },
      "2026-03-01T09:00:00Z",
    );
    await commitOverlay(root, { "app-delivery": true }, "2026-04-10T09:00:00Z");
    await commitOverlay(
      root,
      { "app-delivery": false },
      "2026-05-02T09:00:00Z",
    );

    expect(sinceDate("app-delivery", "nonprod", gitLogAt(root))).toBeNull();
  });

  it("gives null for a flag turned on only in an uncommitted edit", async () => {
    await commitOverlay(
      root,
      { "app-delivery": false },
      "2026-03-01T09:00:00Z",
    );
    await writeFile(join(root, OVERLAY), overlay({ "new-flag": true }));

    expect(sinceDate("new-flag", "nonprod", gitLogAt(root))).toBeNull();
  });

  it("names the folder and the next step when it is not a git repository", async () => {
    const plain = await mkdtemp(join(tmpdir(), "since-date-plain-"));
    try {
      expect(() =>
        sinceDate("app-delivery", "nonprod", gitLogAt(plain)),
      ).toThrow(`Run \`git -C ${plain} status\` to see why`);
    } finally {
      await rm(plain, { recursive: true, force: true });
    }
  });
});
