import { writeFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { removeStepRoots, text } from "./app-images-workflow-support.js";
import {
  DIGEST,
  EVAL,
  FIND,
  KEY,
  NO_COMMIT,
  OTHER_DIGEST,
  READ,
  REF,
  TAG,
  baseFile,
  callsOf,
  evalRun,
  findRun,
  outputOf,
  overlay,
  readOverlay,
  tagRun,
} from "./app-images-workflow-published-range-support.js";

afterEach(removeStepRoots);

describe("the app-images read of the published-range value", () => {
  it.each(["true", "false"])(
    "writes %s as the output when the overlay holds that boolean",
    async (word) => {
      const result = readOverlay(await text(), (path) =>
        writeFileSync(path, overlay({ [KEY]: word === "true" })),
      );
      expect(result.status).toBe(0);
      expect(outputOf(result)).toBe(`published_range=${word}\n`);
    },
  );

  it.each([
    ["the key is missing from features", overlay({})],
    ["the key is the string true", overlay({ [KEY]: "true" })],
  ])("exits 1 and names the fix when %s", async (_case, content) => {
    const result = readOverlay(await text(), (path) =>
      writeFileSync(path, content),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(KEY);
    expect(result.stderr).toContain("rerun the workflow");
    expect(outputOf(result)).toBe("");
  });
});

describe("the app-images workflow reads the published range after the platform checkout", () => {
  it("hands the value to the find, eval and tag steps through a step output", async () => {
    const body = await text();
    expect(body).toContain(
      "PUBLISHED_RANGE: ${{ steps.range.outputs.published_range }}",
    );
    expect(body.indexOf(READ)).toBeLessThan(body.indexOf(FIND));
    expect(body.indexOf(FIND)).toBeLessThan(body.indexOf(EVAL));
    expect(body.indexOf(EVAL)).toBeLessThan(body.indexOf(TAG));
  });
});

describe("the app-images find step reads the published commit only when the flag is true", () => {
  it("reads no tag and writes no base file when the value is false", async () => {
    const result = findRun(await text(), "false", () => ({
      digests: { "published-main": OTHER_DIGEST },
    }));
    expect(result.status).toBe(0);
    expect(callsOf(result)).toEqual([]);
    expect(baseFile(result)).toBeUndefined();
  });

  it("uses the commit of the published-sha tag on the digest that published-main names", async () => {
    const result = findRun(await text(), "true", (commits) => ({
      digests: {
        "published-main": DIGEST,
        [`published-${commits.older}`]: DIGEST,
        [`published-${"2".repeat(40)}`]: OTHER_DIGEST,
      },
    }));
    expect(result.status).toBe(0);
    const base = baseFile(result);
    expect(base).toMatch(/^[0-9a-f]{40}$/);
    expect(result.stdout).toContain(base);
  });
});

describe("the app-images find step falls back to the push base", () => {
  it("falls back to the push base and says so when published-main is missing", async () => {
    const result = findRun(await text(), "true", () => ({ digests: {} }));
    expect(result.status).toBe(0);
    expect(baseFile(result)).toBeUndefined();
    expect(result.stdout).toContain("github.event.before");
  });

  it("falls back when no published-sha tag names the digest of published-main", async () => {
    const result = findRun(await text(), "true", () => ({
      digests: {
        "published-main": DIGEST,
        [`published-${"2".repeat(40)}`]: OTHER_DIGEST,
      },
    }));
    expect(result.status).toBe(0);
    expect(baseFile(result)).toBeUndefined();
    expect(result.stdout).toContain("github.event.before");
  });

  it("falls back when the published commit is not a commit of this checkout", async () => {
    const result = findRun(await text(), "true", () => ({
      digests: {
        "published-main": DIGEST,
        [`published-${"2".repeat(40)}`]: DIGEST,
      },
    }));
    expect(result.status).toBe(0);
    expect(baseFile(result)).toBeUndefined();
    expect(result.stdout).toContain("github.event.before");
  });

  it("falls back for a rerun whose published commit is the head itself", async () => {
    const result = findRun(await text(), "true", (commits) => ({
      digests: {
        "published-main": DIGEST,
        [`published-${commits.head}`]: DIGEST,
      },
    }));
    expect(baseFile(result)).toBeUndefined();
    expect(result.stdout).toContain("github.event.before");
  });

  it("stops and names the fix when the registry answers with an error other than not found", async () => {
    const result = findRun(
      await text(),
      "true",
      () => ({ digests: {} }),
      "UNAUTHORIZED: authentication required",
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("UNAUTHORIZED");
    expect(result.stderr).toContain("rerun the workflow");
  });
});

describe("the app-images eval step takes the published commit as its base only when a base file exists", () => {
  it("passes the published commit to kore eval --base", async () => {
    const published = "3".repeat(40);
    const result = evalRun(await text(), published);
    expect(result.status).toBe(0);
    expect(callsOf(result)).toEqual([
      expect.stringContaining(`--base ${published}`),
    ]);
  });

  it("passes the push base to kore eval --base when there is no base file", async () => {
    const result = evalRun(await text(), undefined);
    expect(result.status).toBe(0);
    expect(callsOf(result)).toEqual([
      expect.stringContaining(`--base ${NO_COMMIT}`),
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
