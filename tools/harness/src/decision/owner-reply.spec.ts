import { describe, expect, it } from "vitest";
import { authoredByOwner } from "./owner-reply.js";

describe("authoredByOwner counts a comment only when its author is the owner login", () => {
  it("counts a comment whose author is the owner login", () => {
    expect(authoredByOwner("corekraft-owner", "corekraft-owner")).toBe(true);
  });

  it("does not count a comment whose author is another login", () => {
    expect(authoredByOwner("another-account", "corekraft-owner")).toBe(false);
  });

  it("does not count a comment whose author could not be read", () => {
    expect(authoredByOwner("", "corekraft-owner")).toBe(false);
    expect(authoredByOwner("", "")).toBe(false);
  });
});
