import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { AdrError } from "./layout.js";
import { charterOnMain, domainSlug } from "./domain.js";

const ROOT = "/repo";

describe("domainSlug", () => {
  it.each(["cli", "app-flags", "names-certificates"])(
    "returns %s, a domain slug, unchanged",
    (slug) => {
      expect(domainSlug(slug)).toBe(slug);
    },
  );

  it.each(["", "Identity", "../identity", "app_flags", "1cli", "identity/x"])(
    "refuses %j and names the fix",
    (value) => {
      expect(() => domainSlug(value)).toThrow(
        new AdrError(
          `"${value}" is not a domain slug; pass one from docs/domains/context-map.md, such as cli.`,
        ),
      );
    },
  );
});

describe("charterOnMain", () => {
  it("asks git whether the charter is on origin/main, from the repository root", async () => {
    const runner = { run: vi.fn<Runner["run"]>() };
    runner.run.mockResolvedValue({ stdout: "", stderr: "", code: 0 });
    await charterOnMain(runner, ROOT, "identity");
    expect(runner.run.mock.calls).toEqual([
      [
        "git",
        ["cat-file", "-e", "origin/main:docs/domains/identity/CHARTER.md"],
        { cwd: ROOT },
      ],
    ]);
  });

  it("is true when git finds the charter on the main ref", async () => {
    const runner = { run: vi.fn<Runner["run"]>() };
    runner.run.mockResolvedValue({ stdout: "", stderr: "", code: 0 });
    expect(await charterOnMain(runner, ROOT, "identity")).toBe(true);
  });

  it.each([1, 128])(
    "is false when git exits %i, so the charter is not on the main ref",
    async (code) => {
      const runner = { run: vi.fn<Runner["run"]>() };
      runner.run.mockResolvedValue({ stdout: "", stderr: "", code });
      expect(await charterOnMain(runner, ROOT, "identity")).toBe(false);
    },
  );
});
