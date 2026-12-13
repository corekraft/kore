import { afterEach, describe, expect, it } from "vitest";
import { removeStepRoots, text } from "./app-images-workflow-support.js";
import {
  DIGEST,
  KEY,
  NO_COMMIT,
  OTHER_DIGEST,
  REF,
  STEPS,
  baseFile,
  callsOf,
  evalRun,
  findRun,
  outputOf,
  readOverlay,
  tagRun,
} from "./app-images-workflow-published-range-support.js";
import type { Commits } from "./app-images-workflow-published-range-support.js";

afterEach(removeStepRoots);

const STALE = `published-${"2".repeat(40)}`;

describe("the app-images read of the published-range value", () => {
  it.each(["true", "false"])(
    "writes %s as the output when the overlay holds that boolean",
    async (word) => {
      const result = readOverlay(await text(), { [KEY]: word === "true" });
      expect(result.status).toBe(0);
      expect(outputOf(result)).toBe(`published_range=${word}\n`);
    },
  );

  it("exits 1 and names the fix when the key is missing from features", async () => {
    const result = readOverlay(await text(), {});
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(KEY);
    expect(result.stderr).toContain("rerun the workflow");
    expect(outputOf(result)).toBe("");
  });

  it("hands the value to the find and tag steps from the step that reads it", async () => {
    const body = await text();
    const env = "PUBLISHED_RANGE: ${{ steps.range.outputs.published_range }}";
    expect(body.split(env)).toHaveLength(3);
    expect(body.indexOf(STEPS.read)).toBeLessThan(body.indexOf(STEPS.find));
    expect(body.indexOf(STEPS.tag)).toBeGreaterThan(body.indexOf(STEPS.eval));
  });
});

describe("the app-images find step reads the published commit only when the flag is true", () => {
  it("reads no tag and writes no base file when the value is false", async () => {
    const result = findRun(await text(), "false", () => ({
      "published-main": DIGEST,
    }));
    expect(result.status).toBe(0);
    expect(callsOf(result)).toEqual([]);
    expect(baseFile(result)).toBeUndefined();
  });

  it("uses the commit of the published-sha tag on the digest that published-main names", async () => {
    const result = findRun(await text(), "true", (commits) => ({
      "published-main": DIGEST,
      [`published-${commits.older}`]: DIGEST,
      [STALE]: OTHER_DIGEST,
    }));
    expect(result.status).toBe(0);
    expect(baseFile(result)).toMatch(/^[0-9a-f]{40}$/);
    expect(result.stdout).toContain(`${baseFile(result)}`);
  });

  it.each([
    ["published-main is missing", () => ({})],
    [
      "no published-sha tag names its digest",
      () => ({ "published-main": DIGEST, [STALE]: OTHER_DIGEST }),
    ],
    [
      "the published commit is not in this checkout",
      () => ({ "published-main": DIGEST, [STALE]: DIGEST }),
    ],
    [
      "the published commit is the head itself, as in a rerun",
      (commits: Commits) => ({
        "published-main": DIGEST,
        [`published-${commits.head}`]: DIGEST,
      }),
    ],
  ])("falls back to the push base when %s", async (_case, registry) => {
    const result = findRun(await text(), "true", registry);
    expect(result.status).toBe(0);
    expect(baseFile(result)).toBeUndefined();
    expect(result.stdout).toContain("github.event.before");
  });

  it("stops and names the fix when the registry answers with an error other than not found", async () => {
    const result = findRun(
      await text(),
      "true",
      () => ({}),
      "UNAUTHORIZED: authentication required",
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("UNAUTHORIZED");
    expect(result.stderr).toContain("rerun the workflow");
  });
});

describe("the app-images find step fails closed when it cannot list the tags", () => {
  it("stops and names the fix instead of falling back when crane ls fails", async () => {
    const result = findRun(await text(), "true", () => ({
      "published-main": DIGEST,
      "ls-fails": DIGEST,
    }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("UNAUTHORIZED: ls refused");
    expect(result.stderr).toContain("rerun the workflow");
  });
});

describe("the app-images eval step takes the published commit as its base only when a base file exists", () => {
  it.each([
    ["the published commit", "3".repeat(40), "3".repeat(40)],
    ["the push base", undefined, NO_COMMIT],
  ])("passes %s to kore eval --base", async (_case, file, expected) => {
    const result = evalRun(await text(), file);
    expect(result.status).toBe(0);
    expect(callsOf(result)).toEqual([
      expect.stringContaining(`--base ${expected}`),
    ]);
  });
});

describe("the app-images tag step tags each signed image published-main and published-sha", () => {
  it("writes no tag when the value is false", async () => {
    const result = tagRun(await text(), "false");
    expect(result.status).toBe(0);
    expect(callsOf(result)).toEqual([]);
  });

  it("tags the signed digest with published-sha before it moves published-main", async () => {
    const result = tagRun(await text(), "true");
    expect(result.status).toBe(0);
    const tags = callsOf(result).filter((line) => line.startsWith("crane tag"));
    expect(tags).toEqual([
      `crane tag ${REF}@${DIGEST} published-${"4".repeat(40)}`,
      `crane tag ${REF}@${DIGEST} published-main`,
    ]);
  });
});
