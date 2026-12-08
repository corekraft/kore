import { describe, expect, it, vi } from "vitest";
import { gateTextsOf, type Api } from "./manifest-source.js";
import { file, withSides } from "./tooling.fixtures.js";

const REPO = "corekraft/kore";
const BASE = "base0000";
const HEAD = "head0000";
const MERGE_BASE = "merge0000";
const PATH = "tools/kore/src/cli/commands-backup-data.ts";

const TEXTS: Record<string, string> = {
  [`${MERGE_BASE}:${PATH}`]: "base text",
  [`${HEAD}:${PATH}`]: "head text",
};

function fakeApi(): Api {
  return vi.fn(async (args: readonly string[]) => {
    const joined = args.join(" ");
    if (joined.includes("/compare/")) {
      return `${MERGE_BASE}\n`;
    }
    const match = /contents\/(.+)\?ref=([^ ]+)/.exec(joined);
    const text = match ? TEXTS[`${match[2]}:${match[1]}`] : undefined;
    if (text === undefined) {
      throw new Error("gh: Not Found (HTTP 404)");
    }
    return text;
  });
}

describe("gateTextsOf reads each changed source at the merge base and at the head", () => {
  it("holds the base text and the head text of a modified file", async () => {
    const changed = file(PATH, [[]]);
    const texts = await gateTextsOf(fakeApi(), REPO, BASE, HEAD, [changed]);
    expect(texts.before.get(PATH)).toBe("base text");
    expect(texts.after.get(PATH)).toBe("head text");
  });

  it("reads nothing for a file the diff adds, since it has no base to gate", async () => {
    const added = withSides(
      { ...file(PATH, [[]]), status: "added" },
      undefined,
      undefined,
    );
    const texts = await gateTextsOf(fakeApi(), REPO, BASE, HEAD, [added]);
    expect(texts.before.has(PATH)).toBe(false);
    expect(texts.after.has(PATH)).toBe(false);
  });

  it("reads nothing for a deleted file", async () => {
    const deleted = { ...file(PATH, [[]]), deleted: true };
    const texts = await gateTextsOf(fakeApi(), REPO, BASE, HEAD, [deleted]);
    expect(texts.before.size).toBe(0);
    expect(texts.after.size).toBe(0);
  });
});
