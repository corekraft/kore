import { beforeEach, expect, test, vi } from "vitest";
import type { AppChange, AppSource } from "./app-source.js";
import { n1Check, type N1Inputs } from "./n1-check.js";
import { n1Range } from "./n1-range.js";

vi.mock("./n1-check.js");

const inputs = { runner: { run: vi.fn() }, dir: "/work/app", baseEnv: {} };

const sourceWith = (changes: AppChange[]): AppSource =>
  ({ changes: async () => changes }) as unknown as AppSource;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(n1Check).mockResolvedValue([]);
});

test("a range that adds no migration ends at once without running the check", async () => {
  const source = sourceWith([
    { status: "M", path: "migrations/V1__init.sql" },
    { status: "A", path: "bff/src/Main.kt" },
  ]);
  expect(await n1Range(source, inputs)).toEqual({ ran: false, failures: [] });
  expect(n1Check).not.toHaveBeenCalled();
});

test("a range that deletes a migration adds none, so it ends at once", async () => {
  const source = sourceWith([{ status: "D", path: "migrations/V1__init.sql" }]);
  expect((await n1Range(source, inputs)).ran).toBe(false);
});

test("a range that adds a migration runs the check with the inputs it was given", async () => {
  const source = sourceWith([{ status: "A", path: "migrations/V4__note.sql" }]);
  expect(await n1Range(source, inputs)).toEqual({ ran: true, failures: [] });
  expect(n1Check).toHaveBeenCalledWith(inputs satisfies N1Inputs);
});

test("a range that adds a migration returns the failures of the check", async () => {
  vi.mocked(n1Check).mockResolvedValue([
    "N-1 check: the previous release's suite failed",
  ]);
  const source = sourceWith([{ status: "A", path: "migrations/V4__note.sql" }]);
  expect(await n1Range(source, inputs)).toEqual({
    ran: true,
    failures: ["N-1 check: the previous release's suite failed"],
  });
});
