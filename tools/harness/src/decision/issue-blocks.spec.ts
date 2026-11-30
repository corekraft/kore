import { describe, expect, it } from "vitest";
import { blockMismatch, spliceBlocks } from "./issue-blocks.js";

const START = "<!-- lanes-status:start -->";
const END = "<!-- lanes-status:end -->";

function bodyWith(inside: string): string {
  return `Intro line\r\n\r\n${START}\n${inside}\n${END}\n\nTail with ünïcode 🚀\r\n`;
}

describe("spliceBlocks keeps the text outside the markers", () => {
  it("replaces the text between the markers and keeps everything outside them byte for byte", () => {
    const next = spliceBlocks(bodyWith("old line one\nold line two"), [
      { name: "lanes-status", content: "new line 1\nnew line 2" },
    ]);

    expect(next).toEqual({
      body: `Intro line\r\n\r\n${START}\nnew line 1\nnew line 2\n${END}\n\nTail with ünïcode 🚀\r\n`,
    });
  });

  it("drops the old text completely, so none of it survives the write", () => {
    const next = spliceBlocks(bodyWith("stale-marker-text"), [
      { name: "lanes-status", content: "fresh" },
    ]);

    expect(next).toEqual({ body: bodyWith("fresh") });
  });

  it("trims blank lines at the start and end of the content, so the markers stay on lines of their own", () => {
    const next = spliceBlocks(bodyWith("old"), [
      { name: "lanes-status", content: "\n\nA line\n\n" },
    ]);

    expect(next).toEqual({ body: bodyWith("A line") });
  });

  it("writes an empty block as one line break between its markers", () => {
    const next = spliceBlocks(bodyWith("old"), [
      { name: "lanes-status", content: "" },
    ]);

    expect(next).toEqual({
      body: `Intro line\r\n\r\n${START}\n${END}\n\nTail with ünïcode 🚀\r\n`,
    });
  });

  it("splices several blocks in order, each inside its own markers and nowhere else", () => {
    const body = `top\n<!-- a:start -->\nold a\n<!-- a:end -->\nmiddle\n<!-- b:start -->\nold b\n<!-- b:end -->\nbottom\n`;

    const next = spliceBlocks(body, [
      { name: "a", content: "new a" },
      { name: "b", content: "new b" },
    ]);

    expect(next).toEqual({
      body: `top\n<!-- a:start -->\nnew a\n<!-- a:end -->\nmiddle\n<!-- b:start -->\nnew b\n<!-- b:end -->\nbottom\n`,
    });
  });
});

describe("spliceBlocks refuses without writing", () => {
  it("refuses a body with neither marker, naming both lines to add and returning no body", () => {
    const next = spliceBlocks("A body with no block in it.", [
      { name: "lanes-status", content: "x" },
    ]);

    expect("error" in next && next.error).toContain(
      `Add ${START} and ${END} on a line of its own`,
    );
    expect("body" in next).toBe(false);
  });

  it("refuses a body with only the start marker, naming just the missing end line", () => {
    const next = spliceBlocks(`${START}\nold\n`, [
      { name: "lanes-status", content: "x" },
    ]);

    expect("error" in next && next.error).toContain(`Add ${END}`);
    expect("error" in next && next.error).not.toContain(`Add ${START}`);
    expect("body" in next).toBe(false);
  });

  it("refuses two start markers for one block, because the block would be ambiguous", () => {
    const next = spliceBlocks(`${START}\na\n${START}\nb\n${END}\n`, [
      { name: "lanes-status", content: "x" },
    ]);

    expect("error" in next && next.error).toContain("exactly one");
    expect("body" in next).toBe(false);
  });

  it("refuses an end marker that sits above its start marker", () => {
    const next = spliceBlocks(`${END}\nmiddle\n${START}\n`, [
      { name: "lanes-status", content: "x" },
    ]);

    expect("error" in next).toBe(true);
    expect("body" in next).toBe(false);
  });

  it("refuses a block name that is not lowercase words joined by dashes", () => {
    const next = spliceBlocks(bodyWith("old"), [
      { name: "Lanes Status", content: "x" },
    ]);

    expect("error" in next && next.error).toContain('"Lanes Status"');
    expect("body" in next).toBe(false);
  });

  it("refuses to write nothing at all", () => {
    expect("error" in spliceBlocks(bodyWith("old"), [])).toBe(true);
  });

  it("refuses the same block name twice in one write", () => {
    const next = spliceBlocks(bodyWith("old"), [
      { name: "lanes-status", content: "a" },
      { name: "lanes-status", content: "b" },
    ]);

    expect("error" in next).toBe(true);
    expect("body" in next).toBe(false);
  });
});

describe("blockMismatch reads a body back", () => {
  it("reports no mismatch when the block holds its content and the other block is unchanged, even after CRLF re-save", () => {
    const other =
      "<!-- coordinator:start -->\ncoordinator text\n<!-- coordinator:end -->";
    const before = `${other}\n${START}\nold\n${END}\n`;
    const after = `${other.replace(/\n/g, "\r\n")}\r\n${START}\r\nnew\r\n${END}\r\n`;

    expect(
      blockMismatch(before, after, [{ name: "lanes-status", content: "new" }]),
    ).toBeUndefined();
  });

  it("names the written block when it does not hold the new content on re-read", () => {
    expect(
      blockMismatch(bodyWith("old"), bodyWith("someone else's edit"), [
        { name: "lanes-status", content: "new" },
      ]),
    ).toBe(
      'the block "lanes-status" did not hold the new content when it was read back',
    );
  });

  it("names another marked block that changed on re-read, and ignores the blocks this write owns", () => {
    const before = `${START}\nmine\n${END}\n<!-- coordinator:start -->\nkept\n<!-- coordinator:end -->\n`;
    const after = `${START}\nmine\n${END}\n<!-- coordinator:start -->\nchanged\n<!-- coordinator:end -->\n`;

    expect(
      blockMismatch(before, after, [{ name: "lanes-status", content: "mine" }]),
    ).toBe(
      'the marked block "coordinator" changed when the body was read back',
    );
  });

  it("names another marked block that vanished on re-read", () => {
    const before = `${START}\nmine\n${END}\n<!-- coordinator:start -->\nkept\n<!-- coordinator:end -->\n`;
    const after = `${START}\nmine\n${END}\n`;

    expect(
      blockMismatch(before, after, [{ name: "lanes-status", content: "mine" }]),
    ).toBe(
      'the marked block "coordinator" changed when the body was read back',
    );
  });
});
