import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { harnessConfigOf, ownerOf } from "./judge-shared.js";
import { ownerLoginFor } from "./judge-owner.js";
import { contextOf, harnessConfig, REPO } from "./judge-command-support.js";

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  harnessConfigOf: vi.fn(),
  ownerOf: vi.fn(() => "owner-from-repo"),
}));

describe("ownerLoginFor", () => {
  it("reads the owner's login from the harness config of the main checkout", async () => {
    const { context } = contextOf("42");
    vi.mocked(bundleMainRoot).mockResolvedValue("/main");
    vi.mocked(harnessConfigOf).mockResolvedValue(
      harnessConfig({ ownerLogin: "junners" }),
    );

    expect(await ownerLoginFor(context, REPO)).toBe("junners");
  });

  it("falls back to the repository owner when the config names no owner", async () => {
    const { context } = contextOf("42");
    vi.mocked(bundleMainRoot).mockResolvedValue("/main");
    vi.mocked(harnessConfigOf).mockResolvedValue(undefined);

    expect(await ownerLoginFor(context, REPO)).toBe("owner-from-repo");
    expect(ownerOf).toHaveBeenCalledWith(REPO);
  });

  it("refuses when the main checkout cannot be found, since the owner cannot then be told apart", async () => {
    const { context } = contextOf("42");
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);

    await expect(ownerLoginFor(context, REPO)).rejects.toBeInstanceOf(
      JudgeError,
    );
  });
});
