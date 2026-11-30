import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { ASK_LABEL, askOwner } from "./ask.js";
import { ENV, INPUT, COMMENT, TARGET, ports } from "./ask-support.js";
import { counterArgumentsOf, outsideProductRefusal } from "./ask-outside.js";
import { classify } from "./classify.js";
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

describe("askOwner", () => {
  it("labels the issue, posts the signed question there, and records decision.routed to the owner", async () => {
    const p = ports();

    const asked = await askOwner(p, INPUT);

    expect(ASK_LABEL).toBe("needs-info");
    expect(p.label).toHaveBeenCalledWith(TARGET, "needs-info");
    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "decision ask",
      "Question for the owner (credentials): Which token should the digest use?\n\nProposed action: Store the new token in the local overlay.\n\nAnswer with a plain comment on this issue.",
    );
    expect(p.post).toHaveBeenCalledWith(TARGET, "SIGNED QUESTION");
    expect(p.record).toHaveBeenCalledWith({
      idea: "0008",
      label: "credentials",
      route: "owner",
      signal: "reserved-category",
      number: 878,
    });
    expect(vi.mocked(p.label).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(p.post).mock.invocationCallOrder[0] as number,
    );
    expect(asked).toEqual({
      idea: "0008",
      category: "credentials",
      issue: "https://github.com/corekraft/kore/issues/878",
      commentUrl: COMMENT,
      signal: "reserved-category",
    });
  });

  it("links the issue number on decision.routed, and records no pane", async () => {
    const p = ports({ env: ENV });

    await askOwner(p, INPUT);

    expect(p.record).toHaveBeenCalledWith({
      idea: "0008",
      label: "credentials",
      route: "owner",
      signal: "reserved-category",
      number: 878,
    });
    expect(vi.mocked(p.record).mock.calls[0]?.[0]).not.toHaveProperty("pane");
  });

  it("does nothing while the decision-advisor flag is off", async () => {
    const p = ports({ flagOn: vi.fn(() => Promise.resolve(false)) });

    await expect(askOwner(p, INPUT)).rejects.toThrow(
      /decision-advisor flag is off/,
    );

    expect(p.target).not.toHaveBeenCalled();
    expect(p.label).not.toHaveBeenCalled();
    expect(p.post).not.toHaveBeenCalled();
    expect(p.record).not.toHaveBeenCalled();
  });

  it("never routes a consent prompt for a destructive command, and posts nothing", async () => {
    vi.mocked(reservedCategory).mockImplementation((text) =>
      text === "Delete the stale release branch." ? "destruction" : undefined,
    );
    const p = ports();

    await expect(
      askOwner(p, { ...INPUT, action: "Delete the stale release branch." }),
    ).rejects.toThrow(/consent for a destructive command is never routed/);

    expect(p.label).not.toHaveBeenCalled();
    expect(p.post).not.toHaveBeenCalled();
    expect(p.record).not.toHaveBeenCalled();
  });
});
