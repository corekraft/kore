import { describe, expect, it } from "vitest";
import { ArchiveError } from "./archive-error.js";

describe("ArchiveError", () => {
  it("carries the message the archive command prints, so the fix is named", () => {
    const error = new ArchiveError(
      "the ledger has no archive: run archive first.",
    );
    expect(error.message).toBe("the ledger has no archive: run archive first.");
  });

  it("is an Error that the archive command can tell apart from any other error", () => {
    const error = new ArchiveError("named");
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ArchiveError);
    expect(new Error("unexpected")).not.toBeInstanceOf(ArchiveError);
  });
});
