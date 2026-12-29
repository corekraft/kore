import { describe, expect, it, vi } from "vitest";
import { hookCommand } from "./io.js";
import { isListed, readLists } from "./test-budget.js";
import {
  ROOT,
  SRC,
  callHandler,
  depsOf,
  one,
  runHook,
  twoDomains,
  withList,
  type Spec,
  type World,
} from "./test-budget-support.js";

vi.mock("./io.js");

const [, , handler] = vi.mocked(hookCommand).mock.calls[0] as Parameters<
  typeof hookCommand
>;

const run = (
  world: World,
  specs: Spec[],
  options: Record<string, string | boolean> = {},
  runMs?: number,
) =>
  runHook(handler, world, specs, options, runMs === undefined ? {} : { runMs });

describe("harness hook test-budget: package run", () => {
  const slowRun: Spec[] = [
    one("security/scan.spec.ts", "a", 1),
    one("images/pin.spec.ts", "a", 1),
    one("images/pin2.spec.ts", "a", 1),
  ];

  it("fails a run over 120 seconds once every list is empty", async () => {
    const world = twoDomains({ security: "" });
    const { code, err } = await run(world, slowRun, {}, 121_300);
    expect(code).toBe(1);
    expect(err).toBe(
      "test-budget: the tools/kore unit run took 121300 ms, 1300 ms over the 120000 ms package budget, startup and global setup included; the slowest specs are printed above, so speed those up or split them (unit tests mock everything outside the unit)\n",
    );
  });

  it("passes a 26 second run, which the former 20 second limit failed", async () => {
    const { code, err } = await run(
      twoDomains({ security: "" }),
      slowRun,
      {},
      26_000,
    );
    expect(code).toBe(0);
    expect(err).toBe("");
  });

  it("does not apply the 120 second limit while any list still names a file", async () => {
    const world = twoDomains({ security: "scan.ts\n" });
    const { code, err } = await run(world, slowRun, {}, 121_300);
    expect(code).toBe(0);
    expect(err).toBe("");
  });
});

describe("harness hook test-budget: the harness package's own limit", () => {
  const HARNESS_SRC = `${ROOT}/tools/harness/src`;

  async function runHarness(
    runMs: number,
    shard?: { index: number; count: number },
  ) {
    const report = JSON.stringify({
      runMs,
      ...(shard === undefined ? {} : { shard }),
      files: [
        {
          name: `${HARNESS_SRC}/hook/io.spec.ts`,
          ms: 1,
          tests: [{ name: "a", ms: 1 }],
        },
      ],
    });
    const { deps } = depsOf({
      files: {
        [`${HARNESS_SRC}/`]: "",
        [`${HARNESS_SRC}/hook/`]: "",
        [`${HARNESS_SRC}/hook/io.spec.ts`]: "",
        [`${ROOT}/report.json`]: report,
      },
    });
    const result = await callHandler(handler, deps, {
      package: "tools/harness",
      report: `${ROOT}/report.json`,
    });
    return { code: result.code ?? 0, err: result.stderr ?? "" };
  }

  it("passes a harness run of 150 seconds, which the 120 second limit of the other packages would fail", async () => {
    const { code, err } = await runHarness(150_000);
    expect(code).toBe(0);
    expect(err).toBe("");
  });

  it("passes a harness run of 203.8 seconds, which a slow runner took with every test green", async () => {
    const { code, err } = await runHarness(203_802);
    expect(code).toBe(0);
    expect(err).toBe("");
  });

  it("passes a shard of the harness run at 149 seconds, under the 150 second shard limit", async () => {
    const { code, err } = await runHarness(149_000, { index: 1, count: 2 });
    expect(code).toBe(0);
    expect(err).toBe("");
  });

  it("fails a harness shard over 150 seconds, although the whole run may take 240", async () => {
    const { code, err } = await runHarness(151_300, { index: 2, count: 2 });
    expect(code).toBe(1);
    expect(err).toBe(
      "test-budget: the tools/harness unit run of shard 2/2 took 151300 ms, 1300 ms over the 150000 ms shard budget, startup and global setup included; the slowest specs are printed above, so speed those up or split them (unit tests mock everything outside the unit)\n",
    );
  });

  it("fails a harness run over 240 seconds once every list is empty", async () => {
    const { code, err } = await runHarness(241_300);
    expect(code).toBe(1);
    expect(err).toBe(
      "test-budget: the tools/harness unit run took 241300 ms, 1300 ms over the 240000 ms package budget, startup and global setup included; the slowest specs are printed above, so speed those up or split them (unit tests mock everything outside the unit)\n",
    );
  });
});

describe("harness hook test-budget: the kore package's shard limit", () => {
  const KORE_SRC = `${ROOT}/tools/kore/src`;

  async function runKore(
    runMs: number,
    shard?: { index: number; count: number },
  ) {
    const report = JSON.stringify({
      runMs,
      ...(shard === undefined ? {} : { shard }),
      files: [
        {
          name: `${KORE_SRC}/hook/io.spec.ts`,
          ms: 1,
          tests: [{ name: "a", ms: 1 }],
        },
      ],
    });
    const { deps } = depsOf({
      files: {
        [`${KORE_SRC}/`]: "",
        [`${KORE_SRC}/hook/`]: "",
        [`${KORE_SRC}/hook/io.spec.ts`]: "",
        [`${ROOT}/report.json`]: report,
      },
    });
    const result = await callHandler(handler, deps, {
      package: "tools/kore",
      report: `${ROOT}/report.json`,
    });
    return { code: result.code ?? 0, err: result.stderr ?? "" };
  }

  it("passes a shard of the kore run at 74 seconds, under the 75 second shard limit", async () => {
    const { code, err } = await runKore(74_000, { index: 1, count: 2 });
    expect(code).toBe(0);
    expect(err).toBe("");
  });

  it("fails a kore shard over 75 seconds, although the whole kore run may take 120", async () => {
    const { code, err } = await runKore(76_300, { index: 2, count: 2 });
    expect(code).toBe(1);
    expect(err).toBe(
      "test-budget: the tools/kore unit run of shard 2/2 took 76300 ms, 1300 ms over the 75000 ms shard budget, startup and global setup included; the slowest specs are printed above, so speed those up or split them (unit tests mock everything outside the unit)\n",
    );
  });

  it("passes an unsharded kore run at 119 seconds, under the 120 second package limit", async () => {
    const { code, err } = await runKore(119_000);
    expect(code).toBe(0);
    expect(err).toBe("");
  });

  it("fails an unsharded kore run over 120 seconds, which the 75 second shard limit does not change", async () => {
    const { code, err } = await runKore(121_300);
    expect(code).toBe(1);
    expect(err).toBe(
      "test-budget: the tools/kore unit run took 121300 ms, 1300 ms over the 120000 ms package budget, startup and global setup included; the slowest specs are printed above, so speed those up or split them (unit tests mock everything outside the unit)\n",
    );
  });
});

describe("harness hook test-budget: missing and header-only lists", () => {
  const domainOnly: World = {
    files: {
      [`${SRC}/`]: "",
      [`${SRC}/security/`]: "",
      [`${SRC}/security/scan.ts`]: "",
    },
  };
  const headerOnly = "# Source files not yet converted to unit tests.\n";

  it("reads a domain with no list as naming no file, the same as a list holding only its header", async () => {
    const missing = await readLists(depsOf(domainOnly).deps, SRC);
    expect([...missing.entries()]).toEqual([]);

    const withHeader = depsOf({
      files: {
        ...domainOnly.files,
        [`${SRC}/security/unconverted.txt`]: headerOnly,
      },
    }).deps;
    const empty = await readLists(withHeader, SRC);
    expect([...empty.entries()]).toEqual([
      [`${SRC}/security/unconverted.txt`, []],
    ]);

    const source = `${SRC}/security/scan.ts`;
    expect(isListed(missing, SRC, source)).toBe(false);
    expect(isListed(empty, SRC, source)).toBe(false);
  });

  it("budgets a domain whose list holds only its header the same as one with no list", async () => {
    const { code, err } = await run(withList(headerOnly), [
      one("security/scan.spec.ts", "scans", 154),
    ]);
    expect(code).toBe(1);
    expect(err).toBe(
      "test-budget: tools/kore/src/security/scan.spec.ts > scans took 154 ms, 54 ms over the 100 ms test budget; its rerun left no readable time; check npx vitest runs in the package\n",
    );
  });

  it("applies the 120 second package limit when no domain has a list at all", async () => {
    const { code, err } = await run(
      twoDomains({}),
      [
        one("security/scan.spec.ts", "a", 1),
        one("images/pin.spec.ts", "a", 1),
        one("images/pin2.spec.ts", "a", 1),
      ],
      {},
      121_300,
    );
    expect(code).toBe(1);
    expect(err).toBe(
      "test-budget: the tools/kore unit run took 121300 ms, 1300 ms over the 120000 ms package budget, startup and global setup included; the slowest specs are printed above, so speed those up or split them (unit tests mock everything outside the unit)\n",
    );
  });
});
