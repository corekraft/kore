import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem, RunResult, Runner } from "../runtime/index.js";
import { MockLintError, mockFindings, mockLintOn } from "./mock-lint.js";

vi.mock("../flag/index.js");

const ROOT = "/repo";
const TMP = "/tmp/lint";
const SPEC = "tools/harness/src/a/unit.spec.ts";

interface World {
  diff?: string;
  headTree?: string[];
  baseTree?: string[];
  head?: [file: string, message: string][];
  base?: [file: string, message: string][];
  fail?: string | string[];
  failStderr?: string;
  lint?: string;
}

const diagnostics = (rows: [string, string][]) =>
  JSON.stringify({
    diagnostics: rows.map(([filename, message]) => ({
      code: "kore(unit-spec-mock)",
      filename,
      message,
      labels: [{ span: { line: 3 } }],
    })),
  });

function arrange(world: World) {
  const calls: string[] = [];
  const written: Record<string, string> = {};
  const run = vi.fn<Runner["run"]>(async (command, args, options) => {
    const line = [command, ...args].join(" ");
    calls.push(line);
    const out = (stdout: string, code = 0): RunResult => ({
      stdout,
      stderr: code === 0 ? "" : (world.failStderr ?? "boom"),
      code,
    });
    if ([world.fail ?? []].flat().some((part) => line.includes(part))) {
      return out("", 1);
    }
    if (line.startsWith("git merge-base")) {
      return out("base000\n");
    }
    if (line.startsWith("git diff")) {
      return out(world.diff ?? `M\t${SPEC}\n`);
    }
    if (line.startsWith("git ls-tree")) {
      const tree = line.includes("base000") ? world.baseTree : world.headTree;
      const asked = args.slice(args.indexOf("--") + 1);
      return out(asked.filter((p) => (tree ?? [SPEC]).includes(p)).join("\n"));
    }
    if (line.startsWith("mktemp")) {
      return out(`${TMP}\n`);
    }
    if (command.endsWith("/oxlint")) {
      const side = options?.cwd === `${TMP}/base` ? world.base : world.head;
      return out(world.lint ?? diagnostics(side ?? []));
    }
    return out("");
  });
  const fs = {
    writeFile: vi.fn(async (path: string, content: string) => {
      written[path] = content;
    }),
  } as unknown as FileSystem;
  return { deps: { runner: { run }, fs }, calls, written, run };
}

const find = (deps: Parameters<typeof mockFindings>[0]) =>
  mockFindings(deps, ROOT, { base: "origin/main", head: "head111" });

const linted = (calls: string[]) =>
  calls
    .filter((line) => line.includes("/oxlint "))
    .map((line) => line.slice(line.indexOf("-f json ") + 8));

describe("mockFindings", () => {
  it("reports only the violations that the spec did not have at the merge base", async () => {
    const { deps } = arrange({
      head: [
        [SPEC, "unmocked x.ts: old one"],
        [SPEC, "unmocked y.ts: new one"],
      ],
      base: [[SPEC, "unmocked x.ts: old one, worded otherwise"]],
    });
    expect(await find(deps)).toEqual([
      { file: SPEC, line: 3, key: "unmocked y.ts", detail: "new one" },
    ]);
  });

  it("lints each side in its own copy of that commit's tools tree, with the rule alone", async () => {
    const { deps, calls, written, run } = arrange({});
    await find(deps);
    expect(calls).toContain(
      `git archive --format=tar --output=${TMP}/head.tar head111 -- tools`,
    );
    expect(calls).toContain(
      `git archive --format=tar --output=${TMP}/base.tar base000 -- tools`,
    );
    expect(run).toHaveBeenCalledWith(
      `${ROOT}/tools/harness/node_modules/.bin/oxlint`,
      ["-c", `${TMP}/oxlint.json`, "-f", "json", SPEC],
      { cwd: `${TMP}/head` },
    );
    expect(JSON.parse(written[`${TMP}/oxlint.json`] as string)).toEqual({
      plugins: [],
      categories: { correctness: "off" },
      jsPlugins: [`${ROOT}/tools/harness/lint/unit-spec-mock/plugin.mjs`],
      rules: { "kore/unit-spec-mock": "warn" },
    });
    expect(calls.at(-1)).toBe(`rm -rf ${TMP}`);
  });

  it("compares a renamed spec with its old path at the merge base", async () => {
    const old = "tools/harness/src/a/old.spec.ts";
    const { deps, calls } = arrange({
      diff: `R090\t${old}\t${SPEC}\n`,
      baseTree: [old],
      head: [[SPEC, "unmocked x.ts: d"]],
      base: [[old, "unmocked x.ts: d"]],
    });
    expect(await find(deps)).toEqual([]);
    expect(linted(calls)).toEqual([SPEC, old]);
  });

  it("counts every violation of a new spec as new, with no base run", async () => {
    const { deps, calls } = arrange({
      diff: `A\t${SPEC}\n`,
      baseTree: [],
      head: [[SPEC, "unmocked x.ts: d"]],
    });
    expect(await find(deps)).toHaveLength(1);
    expect(linted(calls)).toEqual([SPEC]);
  });

  it("lints the sibling spec of a changed source that has one", async () => {
    const { deps, calls } = arrange({
      diff: "M\ttools/harness/src/a/unit.ts\nM\ttools/kore/src/b/lone.ts\n",
    });
    await find(deps);
    expect(linted(calls)).toEqual([SPEC, SPEC]);
  });
});

describe("mockFindings: what it reads and refuses", () => {
  it("builds nothing when no spec is touched, a deleted one included", async () => {
    const { deps, calls } = arrange({
      diff: `D\t${SPEC}\nM\tdocs/a.md\nM\ttools/harness/integration/a.ts\n`,
      headTree: [],
    });
    expect(await find(deps)).toEqual([]);
    expect(calls.filter((c) => c.startsWith("mktemp"))).toEqual([]);
  });

  it("fetches a head commit the checkout does not have", async () => {
    const { deps, calls } = arrange({ fail: "git cat-file" });
    await find(deps);
    expect(calls).toContain("git fetch --quiet origin head111");
  });

  it("names the command that failed, and still removes its copies", async () => {
    const { deps, calls } = arrange({ fail: "git archive" });
    await expect(find(deps)).rejects.toThrow(
      new MockLintError(
        "`git archive` failed: boom. Check that commit head111 exists with `git cat-file -e head111`, then rerun",
      ),
    );
    expect(calls.at(-1)).toBe(`rm -rf ${TMP}`);
  });

  it("tells the user to fetch both commits when git merge-base fails with no output", async () => {
    const { deps } = arrange({ fail: "git merge-base", failStderr: "" });
    await expect(find(deps)).rejects.toThrow(
      new MockLintError(
        "`git merge-base` exited 1 with no output. Fetch both commits with `git fetch origin origin/main head111` and check that they share history, then rerun",
      ),
    );
  });

  it("tells the user to check origin when git fetch of the head fails", async () => {
    const { deps } = arrange({
      fail: ["git cat-file", "git fetch"],
      failStderr: "not our ref",
    });
    await expect(find(deps)).rejects.toThrow(
      new MockLintError(
        "`git fetch` failed: not our ref. Check that origin has commit head111 and that GitHub is reachable, then rerun",
      ),
    );
  });

  it("fails rather than report clean when oxlint prints no diagnostics list", async () => {
    const { deps } = arrange({ lint: "Failed to load JS plugin" });
    await expect(find(deps)).rejects.toThrow(
      "Failed to load JS plugin. Run `npm ci --prefix tools/harness`, then rerun",
    );
  });

  it("fails rather than report clean when a diagnostic is not the rule's", async () => {
    const { deps } = arrange({
      lint: JSON.stringify({
        diagnostics: [
          { filename: "src/a/broken.ts", message: "Unexpected token" },
        ],
      }),
    });
    await expect(find(deps)).rejects.toThrow(
      "oxlint could not lint src/a/broken.ts: Unexpected token. Fix that file so it parses, then rerun",
    );
  });
});

describe("mockLintOn", () => {
  beforeEach(() => {
    vi.mocked(environments).mockResolvedValue(["local"]);
  });

  const withFlag = (features: Record<string, boolean>) =>
    vi.mocked(readOverlay).mockResolvedValue({ features } as never);

  it("is on only while the local overlay turns unit-spec-mock-lint on", async () => {
    const fs = {} as FileSystem;
    withFlag({ "unit-spec-mock-lint": true });
    expect(await mockLintOn(fs, ROOT)).toBe(true);
    withFlag({ "unit-spec-mock-lint": false });
    expect(await mockLintOn(fs, ROOT)).toBe(false);
    withFlag({});
    expect(await mockLintOn(fs, ROOT)).toBe(false);
  });

  it("is off in a checkout with no local environment", async () => {
    vi.mocked(environments).mockResolvedValue([]);
    expect(await mockLintOn({} as FileSystem, ROOT)).toBe(false);
  });
});
