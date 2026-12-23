import { describe, expect, it, vi } from "vitest";
import { openedBody } from "./pr-author-marker.js";
import { requireCleanHoldingTexts } from "./pr-open-holding.js";
import { gatedBody } from "./pr-open-prepare.js";

vi.mock("../judge/index.js");
vi.mock("./judge-shared.js");
vi.mock("./pr-author-marker.js");
vi.mock("./pr-open-pattern.js");
vi.mock("./pr-open-references.js");
vi.mock("./pr-open-flag-mode.js");
vi.mock("./pr-open-holding.js");

describe("gatedBody gates the texts of a holding branch", () => {
  it("hands over the signed body and returns nothing when the scan refuses it", async () => {
    vi.mocked(openedBody).mockResolvedValue("SIGNED\n");
    vi.mocked(requireCleanHoldingTexts).mockRejectedValue(new Error("secret"));
    const context = {
      options: { head: "my-branch" },
      deps: { root: () => Promise.resolve("/repo"), stderr: vi.fn() },
    } as never;

    await expect(
      gatedBody(context, {
        pattern: "feature-flagged",
        idea: "none",
        body: "Summary.\n",
      }),
    ).rejects.toThrow("secret");
    expect(requireCleanHoldingTexts).toHaveBeenCalledWith(context, "SIGNED\n");
  });
});
