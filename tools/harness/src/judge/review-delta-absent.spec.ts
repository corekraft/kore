import { beforeEach, describe, expect, it, vi } from "vitest";
import { withoutSender } from "../sender/index.js";
import { earlierReview } from "./review-delta.js";
import { LISTED, verdict, view } from "./review-delta-support.js";
import { sendBackReason } from "./send-back.js";
import { trustedPrComments } from "./trusted-comments.js";

vi.mock("../sender/index.js", () => ({
  withoutSender: vi.fn<(body: string) => string>(),
}));
vi.mock("./send-back.js", () => ({
  sendBackReason: vi.fn<(body: string) => string | undefined>(),
}));
vi.mock("./trusted-comments.js");

beforeEach(() => {
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(sendBackReason).mockReturnValue(undefined);
  vi.mocked(trustedPrComments).mockImplementation((comments) => comments);
});

describe("earlierReview is undefined unless a verdict names an earlier head", () => {
  it("is undefined when the only verdict is on the current head", () => {
    expect(
      earlierReview(view(verdict("cccccccc")), undefined, LISTED),
    ).toBeUndefined();
  });

  it("is undefined with no verdict comment at all", () => {
    expect(
      earlierReview(
        view("looks good to me", "head aaaaaaaa"),
        undefined,
        LISTED,
      ),
    ).toBeUndefined();
    expect(earlierReview(view(), undefined, LISTED)).toBeUndefined();
  });

  it("is undefined for a verdict that names no head, since the delta has no start", () => {
    expect(
      earlierReview(
        view("principles-review: No violations."),
        undefined,
        LISTED,
      ),
    ).toBeUndefined();
  });
});
