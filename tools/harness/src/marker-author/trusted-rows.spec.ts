import { describe, expect, it } from "vitest";
import { trustedRows } from "./read.js";

const OWNER = "junners";
const owner = { user: { login: OWNER, type: "User" } };
const bot = { user: { login: "kore-judge[bot]", type: "Bot" } };
const outsider = { user: { login: "someone", type: "User" } };

describe("trustedRows: keeps the rows whose author is trusted", () => {
  it("keeps the owner's User rows and the known bots' rows, and drops the rest", () => {
    expect(
      trustedRows([owner, outsider, bot], { owner: OWNER }, "the comments"),
    ).toEqual({ rows: [owner, bot] });
  });

  it("refuses, and names the read, when the rows carry no author field", () => {
    expect(
      trustedRows([{ id: 1 }], { owner: OWNER }, "the comments on issue #7"),
    ).toEqual({
      error: expect.stringContaining(
        "gh api read the comments on issue #7, but the comments carry no author field",
      ),
    });
  });
});
