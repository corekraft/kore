import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..", "..", "..");
const LIST = "apps/agent-runtime/src/main/resources/sandbox-egress-hosts.txt";
const NOT_A_SOURCE =
  /\.md$|\.spec\.[a-z]+$|(^|\/)(src\/test|integration|testing)\/|(^|\/)test_[^/]*\.py$/;
const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);

function hosts(): string[] {
  return readFileSync(join(ROOT, LIST), "utf8").split("\n").filter(Boolean);
}

function named(text: string, host: string): boolean {
  return new RegExp(
    `(?<![a-z0-9.-])${host.replaceAll(".", "\\.")}(?![a-z0-9-])`,
  ).test(text);
}

function listsIn(files: readonly string[]): string[] {
  return files.filter((file) => {
    const text = readFileSync(join(ROOT, file), "utf8");
    return hosts().filter((host) => named(text, host)).length > 1;
  });
}

describe("the hosts that an agent sandbox may reach", () => {
  it("are listed two or more together by no source file but the list", () => {
    const patterns = hosts().flatMap((host) => ["-e", host]);
    const files = execFileSync("git", ["grep", "-l", "-F", ...patterns], {
      cwd: ROOT,
      encoding: "utf8",
      env: gitEnv,
    })
      .split("\n")
      .filter((file) => file !== "" && !NOT_A_SOURCE.test(file));

    expect(listsIn(files)).toEqual([LIST]);
  });
});
