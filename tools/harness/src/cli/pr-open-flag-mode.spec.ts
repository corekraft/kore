import { beforeEach, describe, expect, it, vi } from "vitest";
import { readInventory, type Inventory } from "../guardrail/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import {
  FLAG_NAMES_RULE,
  flagNamesModeOf,
  flagNamesModeOfContext,
} from "./pr-open-flag-mode.js";

vi.mock("../guardrail/index.js", () => ({
  readInventory: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({
  bundleMainRoot: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(bundleMainRoot).mockReset();
  vi.mocked(readInventory).mockReset();
});

function contextOf(): CommandContext {
  return {
    deps: { fs: { readFile: vi.fn() }, root: vi.fn() },
  } as unknown as CommandContext;
}

const row = (mode: "audit" | "enforce") => ({
  rule: FLAG_NAMES_RULE,
  kind: "report" as const,
  mode,
  owner: "tools/harness/src/cli/pr-open-prepare.ts",
});

describe("flagNamesModeOf reads the pr-open flag-names row's mode", () => {
  it("reads audit when the inventory has no row for the rule, so a missing row never refuses", () => {
    const inventory: Inventory = { guardrails: [] };
    expect(flagNamesModeOf(inventory)).toBe("audit");
  });

  it("reads audit when the row is in audit", () => {
    const inventory: Inventory = { guardrails: [row("audit")] };
    expect(flagNamesModeOf(inventory)).toBe("audit");
  });

  it("reads enforce when the row is in enforce", () => {
    const inventory: Inventory = { guardrails: [row("enforce")] };
    expect(flagNamesModeOf(inventory)).toBe("enforce");
  });
});

describe("flagNamesModeOfContext reads the row from the main checkout's inventory", () => {
  it("reads audit, without reading an inventory, when no main checkout is found", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);
    await expect(flagNamesModeOfContext(contextOf())).resolves.toBe("audit");
    expect(readInventory).not.toHaveBeenCalled();
  });

  it("reads the mode the main checkout's inventory gives the row", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue("/main");
    vi.mocked(readInventory).mockResolvedValue({
      guardrails: [row("enforce")],
    });
    await expect(flagNamesModeOfContext(contextOf())).resolves.toBe("enforce");
    expect(readInventory).toHaveBeenCalledWith(expect.any(Function), "/main");
  });
});
