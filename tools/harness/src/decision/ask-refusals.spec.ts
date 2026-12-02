import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { askOwner } from "./ask.js";
import { COMMENT, INPUT, ports } from "./ask-support.js";
import { counterArgumentsOf, outsideProductRefusal } from "./ask-outside.js";
import { classify } from "./classify.js";
import { DecisionError } from "./decision.js";
import { reservedCategory } from "./reserved.js";

vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));
vi.mock("./decision.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decision.js")>()),
  makeDecision: vi.fn(),
}));
vi.mock("./reserved.js", () => ({ reservedCategory: vi.fn() }));
vi.mock("./classify.js", () => ({ classify: vi.fn() }));
vi.mock("./ask-outside.js", () => ({
  outsideProductRefusal: vi.fn(),
  counterArgumentsOf: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(reservedCategory).mockReturnValue(undefined);
  vi.mocked(classify).mockReturnValue({
    route: "owner",
    signal: "reserved-category",
  });
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED QUESTION" });
  vi.mocked(outsideProductRefusal).mockReturnValue(undefined);
  vi.mocked(counterArgumentsOf).mockReturnValue([]);
});

describe("askOwner refusals", () => {
  it("refuses a question the advisor decides, posting nothing, so it goes to decision make", async () => {
    vi.mocked(classify).mockReturnValue({ route: "advisor", signal: "agreed" });
    const p = ports();

    await expect(askOwner(p, INPUT)).rejects.toThrow(
      /is the advisor's, so it is not posted/,
    );

    expect(p.label).not.toHaveBeenCalled();
    expect(p.post).not.toHaveBeenCalled();
    expect(p.record).not.toHaveBeenCalled();
  });

  it("refuses an empty question, and a category name that is not one", async () => {
    const p = ports();

    await expect(askOwner(p, { ...INPUT, question: "  " })).rejects.toThrow(
      DecisionError,
    );
    await expect(
      askOwner(p, { ...INPUT, category: "Bad Name" }),
    ).rejects.toThrow(DecisionError);

    expect(p.post).not.toHaveBeenCalled();
  });

  it("refuses with nothing posted when the sender line cannot be written", async () => {
    vi.mocked(signedBody).mockReturnValue({ error: "no role on this pane." });
    const p = ports();

    await expect(askOwner(p, INPUT)).rejects.toThrow("no role on this pane.");

    expect(p.post).not.toHaveBeenCalled();
    expect(p.record).not.toHaveBeenCalled();
  });

  it("names the posted comment and says not to ask again when the ledger rejects decision.routed", async () => {
    const p = ports({
      record: vi.fn(() =>
        Promise.resolve({ ok: false as const, message: "bad time." }),
      ),
    });

    await expect(askOwner(p, INPUT)).rejects.toThrow(
      `The question was posted at ${COMMENT}, but its route was not recorded: bad time. Do not ask the owner again.`,
    );
  });
});
