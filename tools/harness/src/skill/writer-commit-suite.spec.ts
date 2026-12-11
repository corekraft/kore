import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const writer = readFileSync(join(ROOT, ".claude/agents/writer.md"), "utf8");

describe("the writer's commit checks while related-tests-in-ci is on", () => {
  it("tells a writer that test-related runs only the named specs, except that a named config file runs its whole unit suite", () => {
    expect(writer).toContain(
      "`mise run test-related <files>` runs only the spec files among the files you name, except that a named package config file runs that package's whole unit suite.",
    );
  });

  it("tells a writer that CI check runs no related test for a change that only deletes files", () => {
    expect(writer).toContain(
      "CI check still runs the related tests of each source file a change adds, copies, modifies or renames, and none for a deleted file.",
    );
  });

  it("tells a writer that a commit changing a package config file still runs the whole unit suite", () => {
    expect(writer).toContain(
      "a commit that changes a package's config file (`package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, or kore's `src/test-setup-support.ts`) runs that package's whole unit suite",
    );
  });
});
