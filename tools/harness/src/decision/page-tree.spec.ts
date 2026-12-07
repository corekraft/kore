import { describe, expect, it } from "vitest";
import { PageError } from "./page-error.js";
import { parseTree, renderTree, withEntry } from "./page-tree.js";

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const SHA_C = "c".repeat(40);

describe("a tree listing reads what git ls-tree prints", () => {
  it("reads each line's mode, type, sha and name", () => {
    expect(
      parseTree(
        `100644 blob ${SHA_A}\tindex.html\n040000 tree ${SHA_B}\tdecisions\n`,
      ),
    ).toEqual([
      { mode: "100644", type: "blob", sha: SHA_A, name: "index.html" },
      { mode: "040000", type: "tree", sha: SHA_B, name: "decisions" },
    ]);
  });

  it("names the next step when a line cannot be read", () => {
    expect(() => parseTree("junk")).toThrow(PageError);
    expect(() => parseTree("junk")).toThrow(
      /git ls-tree origin\/owner-pages.*nothing was written/,
    );
  });

  it("reads an empty listing as no entries", () => {
    expect(parseTree("")).toEqual([]);
  });
});

describe("a tree is rendered for git mktree in git's own order", () => {
  it("writes mode, type, sha and a tab before each name", () => {
    expect(
      renderTree([
        { mode: "100644", type: "blob", sha: SHA_A, name: "x.html" },
      ]),
    ).toBe(`100644 blob ${SHA_A}\tx.html\n`);
  });

  it("sorts a directory as if its name ended in a slash, as git does", () => {
    const rendered = renderTree([
      { mode: "040000", type: "tree", sha: SHA_B, name: "a" },
      { mode: "100644", type: "blob", sha: SHA_A, name: "a.txt" },
    ]);
    expect(rendered.split("\n")[0]).toContain("a.txt");
  });
});

describe("one entry replaces or joins a tree by its name", () => {
  it("replaces an entry that has the same name", () => {
    expect(
      withEntry(
        [{ mode: "100644", type: "blob", sha: SHA_A, name: "3280.html" }],
        { mode: "100644", type: "blob", sha: SHA_C, name: "3280.html" },
      ),
    ).toEqual([
      { mode: "100644", type: "blob", sha: SHA_C, name: "3280.html" },
    ]);
  });

  it("adds an entry whose name is new, keeping the others", () => {
    expect(
      withEntry(
        [{ mode: "100644", type: "blob", sha: SHA_A, name: "3280.html" }],
        { mode: "100644", type: "blob", sha: SHA_C, name: "3459.html" },
      ),
    ).toHaveLength(2);
  });
});
