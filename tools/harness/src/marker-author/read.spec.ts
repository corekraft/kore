import { describe, expect, it } from "vitest";
import { authorOf, authorShapeError } from "./read.js";

describe("authorOf", () => {
  it("reads the login and type of a REST user object", () => {
    expect(authorOf({ login: "kore-judge[bot]", type: "Bot" })).toEqual({
      login: "kore-judge[bot]",
      type: "Bot",
    });
  });

  it("reads a null user as no author", () => {
    expect(authorOf(null)).toBeNull();
  });

  it("reads a user with no string type as an author whose type is empty", () => {
    expect(authorOf({ login: "junners" })).toEqual({
      login: "junners",
      type: "",
    });
  });
});

describe("authorShapeError", () => {
  it("accepts an empty list, which has nothing to read", () => {
    expect(authorShapeError([])).toBeUndefined();
  });

  it("refuses a list whose comments carry no user field at all", () => {
    expect(authorShapeError([{ body: "a" }, { body: "b" }])).toMatch(
      /no author field/,
    );
  });

  it("refuses a list whose authors carry no type field at all", () => {
    expect(
      authorShapeError([
        { user: { login: "junners" } },
        { user: { login: "x" } },
      ]),
    ).toMatch(/no type field/);
  });

  it("accepts a list with one null author and the rest typed", () => {
    expect(
      authorShapeError([
        { user: null },
        { user: { login: "junners", type: "User" } },
      ]),
    ).toBeUndefined();
  });

  it("accepts a list whose every author is null, since each one is then ignored", () => {
    expect(authorShapeError([{ user: null }, { user: null }])).toBeUndefined();
  });
});
