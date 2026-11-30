import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveTier, undefinedRoleError } from "./agent-definition.js";
import { contextOf, fakeDeps } from "./deps-support.js";
import { USAGE_ERROR, fail } from "./output.js";
import { tier } from "./tier.js";

vi.mock("./agent-definition.js");
vi.mock("./output.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./output.js")>()),
  fail: vi.fn(),
}));

const MISSING = "Missing the role: run `session tier <role>`.";

beforeEach(() => {
  // fail returns the code it is given, as the real one does, so tier's return value is observable.
  vi.mocked(fail).mockImplementation((_deps, _json, code) => code);
});

describe("tier", () => {
  it("fails with a usage error, without resolving anything, when no role is given", async () => {
    const deps = fakeDeps();

    const code = await tier(contextOf(deps));

    expect(code).toBe(USAGE_ERROR);
    expect(fail).toHaveBeenCalledExactlyOnceWith(
      deps,
      false,
      USAGE_ERROR,
      MISSING,
    );
    expect(resolveTier).not.toHaveBeenCalled();
  });

  it("treats an empty role as missing", async () => {
    const deps = fakeDeps();

    const code = await tier(contextOf(deps, { operand: "" }));

    expect(code).toBe(USAGE_ERROR);
    expect(fail).toHaveBeenCalledWith(deps, false, USAGE_ERROR, MISSING);
  });

  it("fails with the definition's own error when the role has no tier", async () => {
    const deps = fakeDeps();
    vi.mocked(resolveTier).mockResolvedValue({
      error: "No agent definition for reader.",
    });

    const code = await tier(contextOf(deps, { operand: "reader" }));

    expect(code).toBe(USAGE_ERROR);
    expect(fail).toHaveBeenCalledWith(
      deps,
      false,
      USAGE_ERROR,
      "No agent definition for reader.",
    );
  });

  it("prints the model and effort the role launches at, and exits 0", async () => {
    const deps = fakeDeps();
    vi.mocked(resolveTier).mockResolvedValue({
      model: "claude-opus-5-5",
      effort: "high",
    });

    const code = await tier(contextOf(deps, { operand: "writer" }));

    expect(code).toBe(0);
    expect(resolveTier).toHaveBeenCalledWith(deps, "writer", {});
    expect(deps.stdout).toHaveBeenCalledExactlyOnceWith(
      "writer: claude-opus-5-5, effort high\n",
    );
    expect(fail).not.toHaveBeenCalled();
  });

  it("prints one JSON object with the role, model and effort under --json", async () => {
    const deps = fakeDeps();
    vi.mocked(resolveTier).mockResolvedValue({
      model: "claude-opus-5-5",
      effort: "high",
    });

    await tier(contextOf(deps, { operand: "writer", json: true }));

    expect(deps.stdout).toHaveBeenCalledExactlyOnceWith(
      '{"role":"writer","model":"claude-opus-5-5","effort":"high"}\n',
    );
  });

  it("only reads the definition, so it runs no process and writes no file", async () => {
    const deps = fakeDeps();
    vi.mocked(resolveTier).mockResolvedValue({
      model: "claude-opus-5-5",
      effort: "high",
    });

    await tier(contextOf(deps, { operand: "writer" }));

    expect(deps.runner.run).not.toHaveBeenCalled();
    expect(deps.fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("tier: an undefined role", () => {
  it("refuses an undefined role with spawn's refusal, such as a factory role while factory-roles is off, and resolves no tier", async () => {
    const deps = fakeDeps();
    const refusal =
      "Role griller is a factory role, defined under .claude/factory and started only while the factory-roles flag is on in the local overlay, so no session starts. The defined roles are reader, writer.";
    vi.mocked(undefinedRoleError).mockResolvedValue(refusal);

    const code = await tier(contextOf(deps, { operand: "griller" }));

    expect(code).toBe(USAGE_ERROR);
    expect(undefinedRoleError).toHaveBeenCalledWith(deps, "griller");
    expect(fail).toHaveBeenCalledExactlyOnceWith(
      deps,
      false,
      USAGE_ERROR,
      refusal,
    );
    expect(resolveTier).not.toHaveBeenCalled();
    expect(deps.stdout).not.toHaveBeenCalled();
  });

  it("leaves an undefined role that is no factory role to resolveTier's refusal, which names the file to create", async () => {
    const deps = fakeDeps();
    const refusal =
      "Role ghost has no agent definition: .claude/agents/ghost.md was not found in the main checkout /repo. Add it there, then rerun. Nothing was started.";
    vi.mocked(undefinedRoleError).mockResolvedValue(
      "Role ghost has no agent definition, so no session starts.",
    );
    vi.mocked(resolveTier).mockResolvedValue({ error: refusal });

    const code = await tier(contextOf(deps, { operand: "ghost" }));

    expect(code).toBe(USAGE_ERROR);
    expect(undefinedRoleError).not.toHaveBeenCalled();
    expect(fail).toHaveBeenCalledExactlyOnceWith(
      deps,
      false,
      USAGE_ERROR,
      refusal,
    );
  });
});
