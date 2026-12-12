import { afterEach, describe, expect, it } from "vitest";
import {
  READER_TOKEN,
  box,
  gh,
  mints,
  removeBox,
  type Box,
} from "./gh-reader-wrapper-support.js";

const boxes: Box[] = [];
const fresh = (mode: "on" | "off" = "on"): Box => {
  const made = box(mode);
  boxes.push(made);
  return made;
};

afterEach(() => {
  for (const made of boxes.splice(0)) {
    removeBox(made);
  }
});

const ROUTED = `token=${READER_TOKEN}`;
const OWNER = "token=none";
const read = ["pr", "view", "1", "-R", "corekraft/kore"];

describe("the gh wrapper while the reader is off", () => {
  it("sends a known read to the current login", () => {
    const where = fresh("off");

    expect(gh(where, read).stdout).toContain(OWNER);
    expect(mints(where)).toBe(0);
  });
});

describe("the gh wrapper while the reader is on", () => {
  it.each([
    ["pr", "view", "1", "-R", "corekraft/kore"],
    ["pr", "diff", "1", "--repo=corekraft/undercurrent"],
    ["issue", "list", "-R", "corekraft/kore"],
    ["run", "view", "9", "-R", "corekraft/kore"],
    ["api", "repos/corekraft/kore/pulls/1", "--jq", ".state"],
    ["api", "rate_limit"],
  ])("sends the known read gh %s to the reader token", (...args) => {
    expect(gh(fresh(), args).stdout).toContain(ROUTED);
  });

  it.each([
    ["pr", "merge", "1", "--squash", "-R", "corekraft/kore"],
    ["pr", "create", "--title", "x", "-R", "corekraft/kore"],
    ["pr", "view", "1", "--web", "-R", "corekraft/kore"],
    ["auth", "token"],
    ["api", "-X", "POST", "repos/corekraft/kore/issues", "--input", "-"],
    ["api", "user"],
  ])("keeps gh %s on the current login", (...args) => {
    const where = fresh();

    expect(gh(where, args).stdout).toContain(OWNER);
    expect(mints(where)).toBe(0);
  });
});

const SIGNED_TOKEN =
  "ghs_1234567_eyJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJhIn0.Z3gd-xRN_2K";

describe("the gh wrapper and the token it mints", () => {
  it("routes a known read with a signed token that holds dots and hyphens", () => {
    const made = gh(fresh(), read, { FAKE_TOKEN: SIGNED_TOKEN });

    expect(made.stdout).toContain(`token=${SIGNED_TOKEN}`);
    expect(made.stderr).toBe("");
  });

  it.each([
    ["a mint that fails", `refused ${SIGNED_TOKEN} by GitHub`, "1"],
    ["a mint that prints more than a token", `token: ${SIGNED_TOKEN}`, "0"],
  ])("never prints a token after %s", (_case, output, exit) => {
    const where = fresh();
    const extra = { FAKE_TOKEN: output, FAKE_MINT_EXIT: exit };

    const first = gh(where, read, extra);
    const second = gh(where, read, extra);

    for (const made of [first, second]) {
      expect(made.stdout).toContain(OWNER);
      expect(made.stderr).toContain("uses the current login");
      expect(made.stderr).not.toContain("ghs_");
      expect(made.stderr).not.toContain("eyJ");
    }
  });
});
