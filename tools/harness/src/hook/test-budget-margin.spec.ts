import { describe, expect, it, vi } from "vitest";
import { hookCommand } from "./io.js";
import "./test-budget.js";
import {
  REPO,
  one,
  runHook,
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
  timing: { runMs?: number; workers?: number } = {},
) => runHook(handler, world, specs, {}, timing);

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
      { workers: 4 },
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
    const { code, err } = await run(REPO, [
      one("security/scan.spec.ts", "scans", 5, 1201),
    ]);
    expect(code).toBe(1);
    expect(err).toBe(
      `test-budget: ${SCAN} took 1201 ms, 201 ms over the 1000 ms spec file budget at 2 workers (ADR 0200 scales it from 1000 ms at two), import and collection included; mock what the file imports, or split the spec (ADR 0098)\n`,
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
