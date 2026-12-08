import { describe, expect, it } from "vitest";
import { JudgeError } from "./errors.js";
import { requireReadIssues } from "./none-replay.js";

const unread = {
  ref: "#41",
  own: false,
  labels: undefined,
  cause: "HTTP 404: Not Found",
};

const read = { ref: "#42", own: false, labels: ["fix"] };

describe("requireReadIssues stops the replay when a closed issue cannot be read", () => {
  it("throws a JudgeError for the pull request when a closed issue cannot be read", () => {
    expect(() =>
      requireReadIssues(7, { closedIssues: [read, unread] }),
    ).toThrow(JudgeError);
  });

  it("names the issue that could not be read and the cause the read gave", () => {
    expect(() =>
      requireReadIssues(7, { closedIssues: [read, unread] }),
    ).toThrow(
      "pull request #7: closed issue #41 could not be read: HTTP 404: Not Found.",
    );
  });

  it("throws when the closed issues could not be listed at all", () => {
    expect(() => requireReadIssues(7, { closedIssues: undefined })).toThrow(
      "the issues it closes could not be read",
    );
  });

  it("does not throw when every closed issue was read", () => {
    expect(() => requireReadIssues(7, { closedIssues: [read] })).not.toThrow();
  });
});
