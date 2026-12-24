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

describe("the guard judges a heavy run in every folder a cd of the command can reach", () => {
  const outside = "harness harness heavy-run -- rm -f ../x";

  it("refuses a heavy run after a cd inside bash -c, which leaves no folder change behind", async () => {
    const verdict = await bash(`bash -c 'cd tools/harness'; ${outside}`);

    expect(verdict.action).toBe("block");
  });

  it("refuses a heavy run with the enforced heavy-run-form rule when too many cds leave its folder unknown", async () => {
    const verdict = await bash(
      `cd a; cd b; cd c; cd d; cd e; cd f; ${outside}`,
    );

    expect(verdict).toEqual(
      expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
    );
  });

  it("warns in audit on a heavy run after a cd that ; joins, since only the folder before the cd refuses", async () => {
    const verdict = await bash(`cd tools/harness; ${outside}`);

    expect(verdict).toEqual(
      expect.objectContaining({ action: "warn", rule: "heavy-run" }),
    );
  });

  it("refuses a heavy run in a command substitution, where a later cd does not apply", async () => {
    const verdict = await bash(`echo $(${outside}); cd tools/harness`);

    expect(verdict.action).toBe("block");
  });

  it("refuses a heavy run after a cd inside a subshell", async () => {
    const verdict = await bash(`( cd tools/harness ) && ${outside}`);

    expect(verdict.action).toBe("block");
  });

  it("warns in audit on a heavy run after a cd in a pipeline part", async () => {
    const verdict = await bash(`cd tools/harness | ${outside}`);

    expect(verdict).toEqual(
      expect.objectContaining({ action: "warn", rule: "heavy-run" }),
    );
  });

  it("warns in audit on a heavy run after a cd in a background part", async () => {
    const verdict = await bash(`cd tools/harness & ${outside}`);

    expect(verdict).toEqual(
      expect.objectContaining({ action: "warn", rule: "heavy-run" }),
    );
  });

  it("refuses a heavy run written inside a subshell", async () => {
    const verdict = await bash(`(${outside})`);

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
