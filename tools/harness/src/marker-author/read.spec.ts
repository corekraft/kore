import { describe, expect, it } from "vitest";
import { authorOf, authorShapeError, issueAuthorsOf } from "./read.js";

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
    expect(authorShapeError([], "comments")).toBeUndefined();
  });

  it("refuses a list whose comments carry no user field at all", () => {
    expect(
      authorShapeError([{ body: "a" }, { body: "b" }], "comments"),
    ).toMatch(/the comments carry no author field/);
  });

  it("refuses a list whose authors carry no type field at all", () => {
    expect(
      authorShapeError(
        [{ user: { login: "junners" } }, { user: { login: "x" } }],
        "comments",
      ),
    ).toMatch(/no type field/);
  });

  it("accepts a list with one null author and the rest typed", () => {
    expect(
      authorShapeError(
        [{ user: null }, { user: { login: "junners", type: "User" } }],
        "comments",
      ),
    ).toBeUndefined();
  });

  it("accepts a list whose every author is null, since each one is then ignored", () => {
    expect(
      authorShapeError([{ user: null }, { user: null }], "comments"),
    ).toBeUndefined();
  });
});

describe("issueAuthorsOf", () => {
  const page = (rows: unknown[]) => JSON.stringify([rows]);

  it("maps each issue number to the REST user who opened it, read as an author", () => {
    const read = issueAuthorsOf(
      page([
        { number: 7, user: { login: "junners", type: "User" } },
        { number: 9, user: { login: "kore-writer[bot]", type: "Bot" } },
      ]),
      "corekraft/kore",
    );
    expect(read).toEqual({
      value: new Map([
        [7, { login: "junners", type: "User" }],
        [9, { login: "kore-writer[bot]", type: "Bot" }],
      ]),
    });
  });

  it("maps an issue whose user is null to no author, so its marker does not count", () => {
    const read = issueAuthorsOf(
      page([{ number: 3, user: null }]),
      "corekraft/kore",
    );
    expect(read).toEqual({ value: new Map([[3, null]]) });
  });

  it("reads every page the paginated call returned, in order", () => {
    const text = JSON.stringify([
      [{ number: 1, user: { login: "a", type: "User" } }],
      [{ number: 2, user: { login: "b", type: "User" } }],
    ]);
    const read = issueAuthorsOf(text, "corekraft/kore");
    expect("value" in read && [...read.value.keys()]).toEqual([1, 2]);
  });

  it("refuses output that is not JSON, naming the repository and the next step", () => {
    const read = issueAuthorsOf("not json", "corekraft/kore");
    expect(read).toEqual({
      error: expect.stringMatching(/corekraft\/kore.*gh auth status/),
    });
  });

  it("refuses rows that carry no user field, so no issue's author is read as known", () => {
    const read = issueAuthorsOf(page([{ number: 1 }]), "corekraft/kore");
    expect(read).toEqual({
      error: expect.stringMatching(/no author field/),
    });
    expect("value" in read).toBe(false);
  });

  it("refuses rows whose users carry no type, so a bot cannot pass as a user", () => {
    const read = issueAuthorsOf(
      page([{ number: 1, user: { login: "kore-writer[bot]" } }]),
      "corekraft/kore",
    );
    expect(read).toEqual({ error: expect.stringMatching(/no type field/) });
  });
});
