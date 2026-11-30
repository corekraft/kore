import { describe, expect, it } from "vitest";
import { postedVerdictOf, resumeCommand } from "./verdict-ports.js";

// resumeCommand names the command a failed verdict post is resumed with: the same verdict, given again; and
// postedVerdictOf builds what a post returns from its event (#2254). Both are pure, with no dependency to mock.

describe("resumeCommand", () => {
  it("names decision post verdict for the brief's issue, so a rerun records only what a failed run left out", () => {
    expect(resumeCommand(2241)).toBe(
      "`harness decision post verdict --issue 2241`",
    );
  });
});

describe("postedVerdictOf", () => {
  it("takes the issue, door and flags from the event, and the URL, digest and reuse it is given", () => {
    expect(
      postedVerdictOf(
        {
          number: 2241,
          door: "two-way",
          escalates: true,
          outsideProduct: true,
          role: "challenger",
          session: "challenge-2252",
          writerModel: "claude-haiku-5-5",
        },
        "a".repeat(64),
        "https://github.com/corekraft/kore/issues/2241#issuecomment-1",
        true,
      ),
    ).toStrictEqual({
      number: 2241,
      url: "https://github.com/corekraft/kore/issues/2241#issuecomment-1",
      door: "two-way",
      escalates: true,
      outsideProduct: true,
      reused: true,
      session: "challenge-2252",
      digest: "a".repeat(64),
    });
  });
});
