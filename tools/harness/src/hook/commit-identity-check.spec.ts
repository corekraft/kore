import { describe, expect, it } from "vitest";
import {
  ALLOWED_LIST_PATH,
  isAllowed,
  parseAllowList,
  refusals,
  type AllowList,
  type CommitIdentity,
} from "./commit-identity-check.js";

const at = (local: string, domain: string) => `${local}@${domain}`;
const PROJECT_NOREPLY = at("contributor", "users.noreply.github.com");
const WEB_NOREPLY = at("noreply", "github.com");
const BOT = at("12345+release-bot[bot]", "users.noreply.github.com");
const MADE_UP = at("scratch", "example.invalid");
const BOT_SUFFIX = "[bot]@users.noreply.github.com";

const LIST: AllowList = {
  addresses: [PROJECT_NOREPLY, WEB_NOREPLY],
  botSuffixes: [BOT_SUFFIX],
};

const commit = (overrides: Partial<CommitIdentity> = {}): CommitIdentity => ({
  short: "abc1234",
  author: PROJECT_NOREPLY,
  committer: PROJECT_NOREPLY,
  ...overrides,
});

describe("isAllowed: the addresses a commit may carry", () => {
  it("allows the project noreply address on the list", () => {
    expect(isAllowed(PROJECT_NOREPLY, LIST)).toBe(true);
  });

  it("allows the GitHub noreply address that web commits carry", () => {
    expect(isAllowed(WEB_NOREPLY, LIST)).toBe(true);
  });

  it("allows a GitHub bot address that ends in the bot suffix", () => {
    expect(isAllowed(BOT, LIST)).toBe(true);
  });

  it("refuses a made-up address that is not on the list", () => {
    expect(isAllowed(MADE_UP, LIST)).toBe(false);
  });

  it("compares addresses without regard to letter case", () => {
    expect(isAllowed(PROJECT_NOREPLY.toUpperCase(), LIST)).toBe(true);
  });

  it("refuses an address that has the bot suffix only in the middle", () => {
    expect(isAllowed(`${BOT}.example.invalid`, LIST)).toBe(false);
  });

  it("refuses a bot-looking address on another domain", () => {
    expect(isAllowed(at("release-bot[bot]", "example.invalid"), LIST)).toBe(
      false,
    );
  });
});

describe("refusals: the lines a commit range earns", () => {
  it("passes a commit whose author and committer are both allowed", () => {
    expect(refusals([commit()], LIST)).toEqual([]);
  });

  it("passes a commit whose author and committer are both bot addresses", () => {
    expect(refusals([commit({ author: BOT, committer: BOT })], LIST)).toEqual(
      [],
    );
  });

  it("refuses a made-up author and prints the short hash and the field", () => {
    const [line] = refusals([commit({ author: MADE_UP })], LIST);

    expect(line).toContain("abc1234");
    expect(line).toContain("author");
  });

  it("prints only the part after the @ of a refused address", () => {
    const [line] = refusals([commit({ author: MADE_UP })], LIST);

    expect(line).toContain("example.invalid");
    expect(line).not.toContain("scratch");
  });

  it("refuses a refused committer even when the author is allowed", () => {
    const lines = refusals([commit({ committer: MADE_UP })], LIST);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("committer");
    expect(lines[0]).toContain("example.invalid");
  });

  it("names both fields on their own lines when both are refused", () => {
    const lines = refusals(
      [commit({ author: MADE_UP, committer: MADE_UP })],
      LIST,
    );

    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("author");
    expect(lines[1]).toContain("committer");
  });

  it("says an address with no @ has no domain, instead of printing nothing", () => {
    const [line] = refusals([commit({ author: "scratch" })], LIST);

    expect(line).toContain("has no @");
  });
});

describe("parseAllowList: the list file the check reads", () => {
  it("reads the addresses and the bot suffixes of a valid list", () => {
    const text = JSON.stringify({
      addresses: [PROJECT_NOREPLY],
      botSuffixes: [BOT_SUFFIX],
    });

    expect(parseAllowList(text)).toEqual({
      addresses: [PROJECT_NOREPLY],
      botSuffixes: [BOT_SUFFIX],
    });
  });

  it("names the file and the fix when the text is not JSON", () => {
    expect(() => parseAllowList("addresses: [")).toThrow(ALLOWED_LIST_PATH);
    expect(() => parseAllowList("addresses: [")).toThrow("Fix:");
  });

  it("names the missing key when the list has no addresses array", () => {
    expect(() => parseAllowList(JSON.stringify({ botSuffixes: [] }))).toThrow(
      "addresses",
    );
  });
});
