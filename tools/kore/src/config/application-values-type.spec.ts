import { readdir } from "node:fs/promises";
import { beforeEach, expect, expectTypeOf, test, vi } from "vitest";
import { applicationValuesErrors } from "./application-values.js";
import type { ApplicationValues } from "./application-values-type.js";
import {
  fakeEnvironment,
  fakeRepository,
  malformed,
} from "./config-support.js";
import { exists } from "./files.js";

vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  readdir: vi.fn(),
}));
vi.mock("./files.js", () => ({ exists: vi.fn() }));

beforeEach(() => {
  vi.mocked(readdir).mockResolvedValue([
    { name: "grants", isDirectory: () => true },
  ] as never);
  vi.mocked(exists).mockResolvedValue(true);
});

test("an environment may list values files for named applications and may leave the map out", () => {
  const empty: ApplicationValues = {};
  const listed: ApplicationValues = {
    applicationValues: {
      grants: ["infra/environments/local/values/grants.yaml"],
    },
  };
  expectTypeOf(empty.applicationValues).toEqualTypeOf<
    Record<string, string[]> | undefined
  >();
  expectTypeOf(listed.applicationValues).toEqualTypeOf<
    Record<string, string[]> | undefined
  >();
});

test("each named application's values are a list of strings, so a bare path or another value type is refused", async () => {
  expectTypeOf<ApplicationValues>().toEqualTypeOf<{
    applicationValues?: Record<string, string[]>;
  }>();
  expectTypeOf<{
    applicationValues: { grants: string };
  }>().not.toMatchTypeOf<ApplicationValues>();
  expectTypeOf<{
    applicationValues: { grants: number[] };
  }>().not.toMatchTypeOf<ApplicationValues>();
  const bare = fakeRepository({
    environment: fakeEnvironment({
      applicationValues: malformed<Record<string, string[]>>({
        grants: "infra/environments/local/values/grants.yaml",
      }),
    }),
  });
  expect(await applicationValuesErrors(bare)).toEqual([
    "grants: environment applicationValues must be a list of file paths; write the entry as a list of repository-relative paths, or remove it",
  ]);
  const numeric = fakeRepository({
    environment: fakeEnvironment({
      applicationValues: malformed<Record<string, string[]>>({
        grants: [1, 2],
      }),
    }),
  });
  expect(await applicationValuesErrors(numeric)).toEqual([
    "grants: environment applicationValues must be a list of file paths; write the entry as a list of repository-relative paths, or remove it",
  ]);
});
