import { describe, expect, it } from "vitest";
import { evaluate, type GuardContext } from "../../src/hook/index.js";

const writer = {
  root: "/repo",
  cwd: "/repo",
  home: "/home/test",
  role: "writer",
  globMatches: () => Promise.resolve(false),
  modeOf: () => "enforce",
  denyRules: [],
  readFile: () =>
    Promise.reject(Object.assign(new Error("ENOENT"), { code: "ENOENT" })),
} as unknown as GuardContext;

function bash(command: string) {
  return evaluate({ tool_name: "Bash", tool_input: { command } }, writer);
}

describe("the guard judges a heavy run that a shell script or a substitution holds", () => {
  it("refuses a merge that a heavy run runs inside bash -c", async () => {
    const verdict = await bash(
      "bash -c 'harness harness heavy-run -- gh pr merge 1'",
    );

    expect(verdict.action).toBe("block");
  });

  it("refuses a merge that a heavy run runs inside a command substitution", async () => {
    const verdict = await bash(
      "echo $(harness harness heavy-run -- gh pr merge 1)",
    );

    expect(verdict.action).toBe("block");
  });
});

describe("the guard reads a session report body as text, not as a heavy run", () => {
  it("allows a session report whose body quotes a heavy run that would be refused", async () => {
    const verdict = await bash(
      "node skills/bin/harness.mjs session report --outcome done --summary s <<'REPORT'\nharness harness heavy-run -- gh pr merge 1\nREPORT",
    );

    expect(verdict.action).toBe("allow");
  });
});
