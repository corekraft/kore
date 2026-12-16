import { beforeEach, expect, test, vi } from "vitest";
import type { AppSource } from "./app-source.js";
import { contractDeclaration } from "./contract-trailers.js";
import { classifyMigrationFile } from "./migration-file.js";
import { buildPlan } from "./migration-plan.js";
import { migrationCarrier, type CarrierInput } from "./migration-carrier.js";
import { migrationReview, type MigrationReview } from "./migration-rules.js";

vi.mock("./contract-trailers.js");
vi.mock("./migration-file.js");
vi.mock("./migration-plan.js");
vi.mock("./migration-rules.js");

const source = { changes: vi.fn(), headText: vi.fn() };

const withResult = (result: string | undefined): CarrierInput["n1"] => ({
  runner: { run: vi.fn() },
  dir: "/work/leads",
  baseEnv: {},
  result,
});

const input = (n1: CarrierInput["n1"]): CarrierInput => ({
  carries: true,
  source: source as unknown as AppSource,
  message: "feat: add a note\n\nSafety-pattern: expand-contract\n",
  version: "1.2.3+abc1234",
  pattern: "expand-contract",
  changedPaths: ["migrations/V4__note.sql"],
  newFlags: [],
  retiredFlags: [],
  n1,
});

const review = (needsN1: boolean): MigrationReview => ({
  failures: [],
  release: needsN1 ? "expand" : "none",
  migrations: [],
  contract: null,
  needsN1,
});

beforeEach(() => {
  vi.resetAllMocks();
  source.changes.mockResolvedValue([
    { status: "A", path: "migrations/V4__note.sql" },
  ]);
  source.headText.mockResolvedValue("alter table note add column body text");
  vi.mocked(contractDeclaration).mockReturnValue({ failures: [] });
  vi.mocked(classifyMigrationFile).mockReturnValue({
    path: "migrations/V4__note.sql",
    class: "expand",
  });
  vi.mocked(buildPlan).mockReturnValue({} as never);
});

test("a range that adds a migration passes when the n1 job succeeded", async () => {
  vi.mocked(migrationReview).mockReturnValue(review(true));
  expect(
    (await migrationCarrier(input(withResult("success")))).failures,
  ).toEqual([]);
});

test.each(["failure", "skipped", "cancelled"])(
  "a range that adds a migration is refused when the n1 job ended with %s",
  async (result) => {
    vi.mocked(migrationReview).mockReturnValue(review(true));
    const { failures } = await migrationCarrier(input(withResult(result)));
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(`"${result}"`);
  },
);

test("a range that adds a migration is refused when no n1 result and no N-1 steps are given", async () => {
  vi.mocked(migrationReview).mockReturnValue(review(true));
  const { failures } = await migrationCarrier(input(withResult(undefined)));
  expect(failures).toHaveLength(1);
  expect(failures[0]).toContain("the N-1 check needs");
});

test("a range that adds no migration passes whatever the n1 job ended with", async () => {
  vi.mocked(migrationReview).mockReturnValue(review(false));
  for (const result of ["failure", "skipped", "cancelled", undefined]) {
    expect(
      (await migrationCarrier(input(withResult(result)))).failures,
    ).toEqual([]);
  }
});
