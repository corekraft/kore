import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  publicPathGetter,
  runShadow,
  type ShadowPaths,
} from "../src/host-update/index.js";
import type { Runner, RunResult } from "../src/runtime/index.js";

const APPLIED = "a".repeat(40);
const MAIN = "b".repeat(40);
const NOW = new Date("2026-12-10T10:00:00.000Z");
const GIT_COMMANDS = ["clone", "fetch", "rev-parse", "rev-list", "diff-tree"];

interface RunnerCall {
  command: string;
  args: readonly string[];
}

interface Folder {
  root: string;
  paths: ShadowPaths;
}

function makeFolder(): Folder {
  const root = mkdtempSync(join(tmpdir(), "shadow-programs-"));
  writeFileSync(join(root, "applied"), APPLIED);
  return {
    root,
    paths: {
      applied: join(root, "applied"),
      record: join(root, "shadow.jsonl"),
      clone: join(root, "clone"),
    },
  };
}

function markClone({ paths }: Folder): void {
  mkdirSync(paths.clone, { recursive: true });
  writeFileSync(join(paths.clone, "HEAD"), "ref: refs/heads/main\n");
}

function gitAnswer(args: readonly string[]): string {
  const [verb] = args;
  if (verb === "rev-parse") {
    if (args.includes("--is-shallow-repository")) {
      return "false";
    }
    const target = args[args.length - 1] ?? "";
    return target.startsWith(APPLIED) ? APPLIED : MAIN;
  }
  if (verb === "rev-list") {
    return `${MAIN} ${APPLIED}`;
  }
  if (verb === "diff-tree") {
    return ":100644 100644 1111111 2222222 M\0docs/a.md\0";
  }
  return "";
}

function mockRunner(calls: RunnerCall[]): Runner {
  return {
    run: async (command, args): Promise<RunResult> => {
      calls.push({ command, args: [...args] });
      return { code: 0, stdout: gitAnswer(args), stderr: "" };
    },
  };
}

function mockFetch() {
  return vi.fn(
    async (
      _input: string | URL | Request,
      _init?: RequestInit,
    ): Promise<Response> => new Response("[]"),
  );
}

function addressOf(input: string | URL | Request): string {
  if (typeof input === "string") {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

function runIn(
  { paths }: Folder,
  runner: Runner,
  fetcher: ReturnType<typeof mockFetch>,
): Promise<string> {
  return runShadow({
    runner,
    get: publicPathGetter(fetcher),
    now: () => NOW,
    installed: null,
    paths,
  });
}

describe("the host updater shadow over real files and a mock runner", () => {
  let folder: Folder;

  beforeEach(() => {
    folder = makeFolder();
  });

  afterEach(() => {
    rmSync(folder.root, { recursive: true, force: true });
  });

  it("gives the verdict current when the clone folder has no HEAD yet", async () => {
    const line = await runIn(folder, mockRunner([]), mockFetch());

    expect(JSON.parse(line).verdict).toBe("current");
  });

  it("gives the verdict current when the clone folder already has a HEAD", async () => {
    markClone(folder);

    const line = await runIn(folder, mockRunner([]), mockFetch());

    expect(JSON.parse(line).verdict).toBe("current");
  });

  it("clones bare when there is no HEAD, and fetches without cloning when there is one", async () => {
    const withoutHead: RunnerCall[] = [];
    await runIn(folder, mockRunner(withoutHead), mockFetch());

    expect(withoutHead.some((call) => call.args[0] === "clone")).toBe(true);
    expect(
      withoutHead.find((call) => call.args[0] === "clone")?.args,
    ).toContain("--bare");

    const withHead: RunnerCall[] = [];
    markClone(folder);
    await runIn(folder, mockRunner(withHead), mockFetch());

    expect(withHead.some((call) => call.args[0] === "fetch")).toBe(true);
    expect(withHead.some((call) => call.args[0] === "clone")).toBe(false);
  });

  it("runs only the git commands the judge reads", async () => {
    const calls: RunnerCall[] = [];

    await runIn(folder, mockRunner(calls), mockFetch());

    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call.command).toBe("git");
      expect(GIT_COMMANDS).toContain(call.args[0]);
    }
  });

  it("sends only GET requests to the public GitHub API", async () => {
    const fetcher = mockFetch();

    await runIn(folder, mockRunner([]), fetcher);

    expect(fetcher).toHaveBeenCalled();
    for (const [input, init] of fetcher.mock.calls) {
      expect(init?.method).toBe("GET");
      expect(addressOf(input).startsWith("https://api.github.com/")).toBe(true);
    }
  });

  it("appends one record line for each run in the folder", async () => {
    await runIn(folder, mockRunner([]), mockFetch());
    markClone(folder);
    await runIn(folder, mockRunner([]), mockFetch());

    const lines = readFileSync(folder.paths.record, "utf8")
      .split("\n")
      .filter((line) => line !== "");
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(JSON.parse(line).verdict).toBe("current");
    }
  });
});
