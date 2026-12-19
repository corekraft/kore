import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import type { Fetch } from "./ingest.js";
import { mandatesRunOf, MANDATES_FLAG } from "./mandates-run.js";

const OBSERVED = "2026-12-19T10:00:00Z";
const ROOT = "/repo";
const OVERLAY_PATH = `${ROOT}/infra/environments/nonprod/environment.yaml`;
const RELEASE_PATH = `${ROOT}/infra/environments/nonprod/services/undercurrent.release.json`;
const RELEASE_COMMIT = "a".repeat(40);

async function readFrom(
  files: Record<string, string>,
  path: string,
): Promise<string> {
  const text = files[path];
  if (text === undefined) {
    throw Object.assign(new Error(`no file ${path}`), { code: "ENOENT" });
  }
  return text;
}

function filesOf(files: Record<string, string>): FileSystem {
  return {
    readdir: async () => [],
    readFile: async (path: string) => readFrom(files, path),
  } as unknown as FileSystem;
}

function overlayWith(value: boolean): string {
  return JSON.stringify({ features: { [MANDATES_FLAG]: value } });
}

const FILES = {
  [RELEASE_PATH]: JSON.stringify({ spec: { commit: RELEASE_COMMIT } }),
};

function fetchThatAnswersNothing(): { fetch: Fetch; calls: string[] } {
  const calls: string[] = [];
  const fetch: Fetch = async (input) => {
    calls.push(input.toString());
    return new Response("{}", { status: 200 });
  };
  return { fetch, calls };
}

describe("the stderr of a failed GitHub read", () => {
  it("writes each failed read to stderr as one line that holds no token", async () => {
    const lines: string[] = [];

    const rows = await mandatesRunOf({
      fs: filesOf({ ...FILES, [OVERLAY_PATH]: overlayWith(true) }),
      root: ROOT,
      environment: "kore-nonprod",
      observedAt: OBSERVED,
      env: { GITHUB_TOKEN: "read-token-for-test" },
      fetch: async (input) => {
        if (input.toString().includes("/labels/")) {
          return new Response("{}", { status: 200 });
        }
        throw new Error("connection reset");
      },
      stderr: (text) => lines.push(text),
    });

    expect(rows?.length).toBeGreaterThan(0);
    expect(lines.some((text) => text.includes("could not be read"))).toBe(true);
    expect(
      lines.every(
        (text) => text.endsWith("\n") && !text.slice(0, -1).includes("\n"),
      ),
    ).toBe(true);
    expect(lines.some((text) => text.includes("read-token-for-test"))).toBe(
      false,
    );
  });
});

describe("the run of the mandates section", () => {
  it("builds no section and reads no GitHub answer while the flag is off", async () => {
    const { fetch, calls } = fetchThatAnswersNothing();

    const rows = await mandatesRunOf({
      fs: filesOf({ ...FILES, [OVERLAY_PATH]: overlayWith(false) }),
      root: ROOT,
      environment: "kore-nonprod",
      observedAt: OBSERVED,
      env: { GITHUB_TOKEN: "read-token-for-test" },
      fetch,
    });

    expect(rows).toBeUndefined();
    expect(calls).toEqual([]);
  });

  it("builds the section when the overlay of the environment turns the flag on", async () => {
    const { fetch, calls } = fetchThatAnswersNothing();

    const rows = await mandatesRunOf({
      fs: filesOf({ ...FILES, [OVERLAY_PATH]: overlayWith(true) }),
      root: ROOT,
      environment: "kore-nonprod",
      observedAt: OBSERVED,
      env: { GITHUB_TOKEN: "read-token-for-test" },
      fetch,
    });

    expect(rows?.map((row) => row.name)).toEqual(
      expect.arrayContaining(["Undercurrent", "attachments"]),
    );
    expect(calls.length).toBeGreaterThan(0);
  });

  it("reads the release commit from the release record of the nonprod environment", async () => {
    const { fetch } = fetchThatAnswersNothing();
    const files = { ...FILES, [OVERLAY_PATH]: overlayWith(true) };
    const read = vi.fn((path: string) => readFrom(files, path));

    const rows = await mandatesRunOf({
      fs: { readFile: read, readdir: async () => [] } as unknown as FileSystem,
      root: ROOT,
      environment: "kore-nonprod",
      observedAt: OBSERVED,
      env: {},
      fetch,
    });

    expect(read).toHaveBeenCalledWith(RELEASE_PATH);
    expect(
      rows?.find((row) => row.name === "Undercurrent")?.release?.nonprodCommit,
    ).toBe(RELEASE_COMMIT);
  });

  it("keeps the flag off when the overlay of the environment cannot be read", async () => {
    const { fetch, calls } = fetchThatAnswersNothing();

    const rows = await mandatesRunOf({
      fs: filesOf({}),
      root: ROOT,
      environment: "kore-nonprod",
      observedAt: OBSERVED,
      env: {},
      fetch,
    });

    expect(rows).toBeUndefined();
    expect(calls).toEqual([]);
  });
});

describe("a malformed overlay", () => {
  it("names the overlay and the fix when its JSON is malformed", async () => {
    const { fetch } = fetchThatAnswersNothing();

    const run = mandatesRunOf({
      fs: filesOf({ [OVERLAY_PATH]: "{ features: " }),
      root: ROOT,
      environment: "kore-nonprod",
      observedAt: OBSERVED,
      env: {},
      fetch,
    });

    await expect(run).rejects.toThrow(
      `${OVERLAY_PATH} is not valid JSON, so the flag ${MANDATES_FLAG} cannot be read. Repair the JSON in ${OVERLAY_PATH}, then run the command again.`,
    );
  });

  it("names the release record and the fix when its JSON is malformed", async () => {
    const { fetch } = fetchThatAnswersNothing();

    const run = mandatesRunOf({
      fs: filesOf({
        [OVERLAY_PATH]: overlayWith(true),
        [RELEASE_PATH]: "{ spec",
      }),
      root: ROOT,
      environment: "kore-nonprod",
      observedAt: OBSERVED,
      env: {},
      fetch,
    });

    await expect(run).rejects.toThrow(
      `${RELEASE_PATH} is not valid JSON, so the release commit cannot be read. Repair the JSON in ${RELEASE_PATH}, then run the command again.`,
    );
  });
});
