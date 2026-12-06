import { describe, expect, it, vi } from "vitest";
import { askOwner } from "./ask.js";
import { INPUT, ports } from "./ask-support.js";
import { classify } from "./classify.js";

vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));
vi.mock("./reserved.js", () => ({ reservedCategory: vi.fn() }));
vi.mock("./classify.js", () => ({ classify: vi.fn() }));
vi.mock("./ask-outside.js", () => ({
  outsideProductRefusal: vi.fn(),
  counterArgumentsOf: vi.fn(),
}));

describe("askOwner with the charter matcher on", () => {
  it("classifies with the charter matcher and posts nothing for the advisor's question", async () => {
    vi.mocked(classify).mockReturnValue({ route: "advisor", signal: "agreed" });
    const p = ports({
      charterMatcherOn: vi.fn(() => Promise.resolve(true)),
    });

    await expect(askOwner(p, INPUT)).rejects.toThrow(/advisor's/);

    expect(classify).toHaveBeenCalledWith(
      expect.objectContaining({ charterOn: true }),
    );
    expect(p.post).not.toHaveBeenCalled();
  });
});
