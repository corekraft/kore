import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { askOwner } from "./ask.js";
import {
  BRIEF,
  COMMENT,
  ENV,
  INPUT,
  QUESTION_TEXT,
  REFUSAL,
  TARGET,
  ports,
} from "./ask-support.js";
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

describe("askOwner with decision-ask-outside-product off", () => {
  it("reads no brief and checks no verdict, and posts and labels as on main", async () => {
    const p = ports({ outsideProductOn: vi.fn(() => Promise.resolve(false)) });

    const asked = await askOwner(p, INPUT);

    expect(p.read).not.toHaveBeenCalled();
    expect(outsideProductRefusal).not.toHaveBeenCalled();
    expect(counterArgumentsOf).not.toHaveBeenCalled();
    expect(signedBody).toHaveBeenCalledWith(ENV, "decision ask", QUESTION_TEXT);
    expect(p.label).toHaveBeenCalledWith(TARGET, "needs-info");
    expect(p.post).toHaveBeenCalledWith(TARGET, "SIGNED QUESTION");
    expect(asked.commentUrl).toBe(COMMENT);
  });
});

describe("askOwner with decision-ask-outside-product on", () => {
  it("refuses with the check's reason, and labels and posts nothing", async () => {
    vi.mocked(outsideProductRefusal).mockReturnValue(REFUSAL);
    const p = ports({ outsideProductOn: vi.fn(() => Promise.resolve(true)) });

    await expect(askOwner(p, INPUT)).rejects.toThrow(
      new DecisionError(REFUSAL),
    );

    expect(p.read).toHaveBeenCalledWith(TARGET);
    expect(outsideProductRefusal).toHaveBeenCalledWith(BRIEF, 878);
    expect(p.label).not.toHaveBeenCalled();
    expect(p.post).not.toHaveBeenCalled();
    expect(p.record).not.toHaveBeenCalled();
  });

  it("posts and labels as before when the check passes", async () => {
    const p = ports({ outsideProductOn: vi.fn(() => Promise.resolve(true)) });

    const asked = await askOwner(p, INPUT);

    expect(p.label).toHaveBeenCalledWith(TARGET, "needs-info");
    expect(p.post).toHaveBeenCalledWith(TARGET, "SIGNED QUESTION");
    expect(asked.commentUrl).toBe(COMMENT);
  });

  it("posts nothing when the issue cannot be read", async () => {
    const p = ports({
      outsideProductOn: vi.fn(() => Promise.resolve(true)),
      read: vi.fn(() =>
        Promise.reject(new DecisionError("gh issue view failed.")),
      ),
    });

    await expect(askOwner(p, INPUT)).rejects.toThrow("gh issue view failed.");

    expect(p.post).not.toHaveBeenCalled();
    expect(p.label).not.toHaveBeenCalled();
  });
});
