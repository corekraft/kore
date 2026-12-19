import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, Runner } from "../runtime/index.js";
import { ALLOWED_LIST_PATH } from "./commit-identity-check.js";
import { hookCommand, type HookContext } from "./io.js";
import "./commit-identity.js";

vi.mock("./io.js");

const ROOT = "/repo";
const BASE = "aaaa111";
const HEAD = "bbbb222";
const at = (local: string, domain: string) => `${local}@${domain}`;
const PROJECT_NOREPLY = at("contributor", "users.noreply.github.com");
const MADE_UP = at("scratch", "example.invalid");
const NUL = "\u0000";

const built = vi.mocked(hookCommand).mock.calls;
const call = built.find((args) => args[0] === "commit-identity");
if (call === undefined) {
  throw new Error("commit-identity did not build its hook");
}
const handler = call[2] as (context: HookContext) => Promise<unknown>;

type Answer = { stdout: string; stderr: string; code: number };

function logOf(...rows: [string, string, string][]): string {
  return rows.map((row) => row.join(NUL)).join("\n") + "\n";
}

function runnerWith(options: {
  log?: string;
  listAt?: Readonly<Record<string, string>>;
}) {
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    if (args[0] === "log") {
      return {
        stdout: options.log ?? "",
        stderr: "",
        code: 0,
      } satisfies Answer;
    }
    const ref = (args[1] ?? "").split(":")[0] ?? "";
    const text = options.listAt?.[ref];
    return text === undefined
      ? {
          stdout: "",
          stderr: `fatal: path '${ALLOWED_LIST_PATH}' does not exist in '${ref}'`,
          code: 128,
        }
      : { stdout: text, stderr: "", code: 0 };
  });
  return { runner: { run } as unknown as Runner, run };
}

const LIST = JSON.stringify({
  addresses: [PROJECT_NOREPLY],
  botSuffixes: ["[bot]@users.noreply.github.com"],
});

function runHandler(
  deps: CliDeps,
  options: Record<string, string | boolean> = {
    base: BASE,
    head: HEAD,
    strict: true,
  },
) {
  const context: HookContext = {
    deps,
    payload: undefined,
    options,
    operand: undefined,
  };
  return handler(context);
}

function depsWith(runner: Runner): CliDeps {
  return { runner, root: () => Promise.resolve(ROOT) } as unknown as CliDeps;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("commit-identity hook: the commits it reads", () => {
  it("reads each commit between the base and the head", async () => {
    const { runner, run } = runnerWith({
      log: logOf(["abc1234", PROJECT_NOREPLY, PROJECT_NOREPLY]),
      listAt: { [BASE]: LIST },
    });

    await runHandler(depsWith(runner));

    expect(run).toHaveBeenCalledWith(
      "git",
      expect.arrayContaining([`${BASE}..${HEAD}`]),
      { cwd: ROOT },
    );
  });

  it("exits 0 with nothing printed when the range has no commits", async () => {
    const { runner } = runnerWith({ log: "", listAt: { [BASE]: LIST } });

    expect(await runHandler(depsWith(runner))).toEqual({});
  });
});

describe("commit-identity hook: the list it reads", () => {
  it("reads the list from the base commit, so a head cannot allow its own address", async () => {
    const { runner, run } = runnerWith({
      log: logOf(["abc1234", MADE_UP, MADE_UP]),
      listAt: {
        [BASE]: LIST,
        [HEAD]: JSON.stringify({ addresses: [MADE_UP] }),
      },
    });

    const result = (await runHandler(depsWith(runner))) as { code: number };

    expect(result.code).toBe(1);
    expect(run).not.toHaveBeenCalledWith(
      "git",
      [`show`, `${HEAD}:${ALLOWED_LIST_PATH}`],
      expect.anything(),
    );
  });

  it("reads the list from the head only while the base has none yet", async () => {
    const { runner } = runnerWith({
      log: logOf(["abc1234", PROJECT_NOREPLY, PROJECT_NOREPLY]),
      listAt: { [HEAD]: LIST },
    });

    expect(await runHandler(depsWith(runner))).toEqual({});
  });

  it("names the list file and its fix when neither commit has one", async () => {
    const { runner } = runnerWith({
      log: logOf(["abc1234", PROJECT_NOREPLY, PROJECT_NOREPLY]),
    });

    await expect(runHandler(depsWith(runner))).rejects.toThrow(
      ALLOWED_LIST_PATH,
    );
  });
});

describe("commit-identity hook: the result it gives", () => {
  it("exits 0 with nothing printed when every commit is allowed", async () => {
    const { runner } = runnerWith({
      log: logOf(["abc1234", PROJECT_NOREPLY, PROJECT_NOREPLY]),
      listAt: { [BASE]: LIST },
    });

    expect(await runHandler(depsWith(runner))).toEqual({});
  });

  it("exits 1 with one line per refused field, then the fix", async () => {
    const { runner } = runnerWith({
      log: logOf(["abc1234", MADE_UP, PROJECT_NOREPLY]),
      listAt: { [BASE]: LIST },
    });

    const result = (await runHandler(depsWith(runner))) as {
      code: number;
      stderr: string;
    };

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("commit abc1234 author");
    expect(result.stderr).toContain("example.invalid");
    expect(result.stderr).not.toContain("scratch");
    expect(result.stderr).toContain("Fix:");
  });

  it("refuses a run with no --base and names the flag", async () => {
    const { runner } = runnerWith({ listAt: { [BASE]: LIST } });

    await expect(
      runHandler(depsWith(runner), { head: HEAD, strict: true }),
    ).rejects.toThrow("--base");
  });

  it("refuses a run with no --head and names the flag", async () => {
    const { runner } = runnerWith({ listAt: { [BASE]: LIST } });

    await expect(
      runHandler(depsWith(runner), { base: BASE, strict: true }),
    ).rejects.toThrow("--head");
  });
});
