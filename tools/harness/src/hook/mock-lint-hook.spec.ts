import { describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { hookCommand, type HookContext } from "./io.js";
import { mockFindings, mockLintOn } from "./mock-lint.js";
import "./mock-lint-hook.js";

vi.mock("./io.js");
vi.mock("./mock-lint.js");

const [name, , handler, shape] = vi.mocked(hookCommand).mock
  .calls[0] as Parameters<typeof hookCommand>;

const FINDING = {
  file: "tools/harness/src/a.spec.ts",
  line: 4,
  key: "unmocked b.ts",
  detail: "mock it, 100%",
};

async function run(
  on: boolean,
  options: Record<string, string> = { base: "b", head: "h" },
  env: Record<string, string> = {},
) {
  vi.mocked(mockLintOn).mockResolvedValue(on);
  vi.mocked(mockFindings).mockResolvedValue([FINDING]);
  const deps = { env, root: async () => "/repo" } as unknown as CliDeps;
  return handler({ deps, options } as unknown as HookContext);
}

describe("harness hook unit-spec-mocks", () => {
  it("registers as unit-spec-mocks with a base and a head, failing open on a fault", () => {
    expect(name).toBe("unit-spec-mocks");
    expect(shape).toEqual({
      flags: { base: "string", head: "string" },
      payload: false,
      help: expect.objectContaining({ purpose: expect.any(String) }),
    });
  });

  it("lints nothing, and asks for both commits, when one is missing", async () => {
    vi.mocked(mockFindings).mockClear();
    const result = await run(true, { base: "b" });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("--base <sha> --head <sha>");
    expect(mockFindings).not.toHaveBeenCalled();
  });

  it("reads and reports nothing while the flag is off", async () => {
    expect(await run(false)).toEqual({ code: 0 });
    expect(mockFindings).not.toHaveBeenCalled();
  });

  it("warns on each new violation and does not fail", async () => {
    expect(await run(true)).toEqual({
      code: 0,
      stdout:
        "unit-spec-mock (audit): tools/harness/src/a.spec.ts:4: unmocked b.ts: mock it, 100%\n",
    });
    expect(mockFindings).toHaveBeenCalledWith(expect.anything(), "/repo", {
      base: "b",
      head: "h",
    });
  });

  it("annotates the file in a GitHub Actions run", async () => {
    const result = await run(
      true,
      { base: "b", head: "h" },
      { GITHUB_ACTIONS: "true" },
    );
    expect(result.stdout).toBe(
      "::warning file=tools/harness/src/a.spec.ts,line=4::unit-spec-mock (audit): unmocked b.ts: mock it, 100%25\n",
    );
  });
});
