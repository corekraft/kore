import { describe, expect, it, vi } from "vitest";
import { hookCommand } from "./io.js";
import "./test-budget.js";
import { checkoutOf, loadReport } from "./test-budget-checkout.js";
import {
  REPO,
  ROOT,
  callHandler,
  depsOf,
  one,
  reportOf,
  type Spec,
  type World,
} from "./test-budget-support.js";
import type { BudgetReport } from "./test-budget-reporter.js";

vi.mock("./io.js");
vi.mock("./test-budget-checkout.js");

const hookCall = vi.mocked(hookCommand).mock.calls[0];
if (hookCall === undefined) {
  throw new Error(
    "hookCommand was never called on import of ./test-budget.js. Check that test-budget.ts registers its hook with hookCommand at module scope.",
  );
}
const [, , handler] = hookCall;

const REPORT_PATH = `${ROOT}/report.json`;

async function run(
  world: World,
  specs: Spec[],
  workers?: number,
): Promise<{ code: number; out: string; err: string }> {
  const report: BudgetReport = JSON.parse(reportOf(specs, undefined, workers));
  vi.mocked(checkoutOf).mockResolvedValueOnce(ROOT);
  vi.mocked(loadReport).mockResolvedValueOnce({ root: ROOT, report });
  const { deps } = depsOf(world);
  const result = await callHandler(handler, deps, {
    package: "tools/kore",
    report: REPORT_PATH,
  });
  return {
    code: result.code ?? 0,
    out: result.stdout ?? "",
    err: result.stderr ?? "",
  };
}

const SCAN = "tools/kore/src/security/scan.spec.ts";

describe("harness hook test-budget: spec file margin", () => {
  it("passes a spec file over budget by less than the margin at two workers, with a warning", async () => {
    const { code, out, err } = await run(REPO, [
      one("security/scan.spec.ts", "scans", 5, 1102),
    ]);
    expect(code).toBe(0);
    expect(err).toBe("");
    expect(out).toContain(
      `test-budget: ${SCAN} took 1102 ms, 102 ms over the 1000 ms spec file budget at 2 workers, within the 200 ms margin, so it passes; mock what the file imports, or split the spec before it goes over the margin\n`,
    );
  });

  it("passes a spec file over budget by less than the margin at four workers, with a warning", async () => {
    const { code, out, err } = await run(
      REPO,
      [one("security/scan.spec.ts", "scans", 5, 2114)],
      4,
    );
    expect(code).toBe(0);
    expect(err).toBe("");
    expect(out).toContain(
      `test-budget: ${SCAN} took 2114 ms, 114 ms over the 2000 ms spec file budget at 4 workers, within the 400 ms margin, so it passes; mock what the file imports, or split the spec before it goes over the margin\n`,
    );
  });

  it("passes a spec file exactly at the margin, with a warning", async () => {
    const { code, out } = await run(REPO, [
      one("security/scan.spec.ts", "scans", 5, 1200),
    ]);
    expect(code).toBe(0);
    expect(out).toContain("within the 200 ms margin");
  });

  it("fails a spec file one millisecond past the margin", async () => {
    const { code, out, err } = await run(REPO, [
      one("security/scan.spec.ts", "scans", 5, 1201),
    ]);
    expect(code).toBe(1);
    expect(out).not.toContain("so it passes");
    expect(err).toBe(
      `test-budget: ${SCAN} took 1201 ms, 201 ms over the 1000 ms spec file budget and its 200 ms margin at 2 workers (ADR 0200 scales it from 1000 ms at two), import and collection included; mock what the file imports, or split the spec (ADR 0098)\n`,
    );
  });

  it("does not warn about a spec file under its budget", async () => {
    const { code, out } = await run(REPO, [
      one("security/scan.spec.ts", "scans", 5, 900),
    ]);
    expect(code).toBe(0);
    expect(out).not.toContain("margin");
  });
});
