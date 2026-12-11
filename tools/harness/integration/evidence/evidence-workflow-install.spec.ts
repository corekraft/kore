import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const evidenceWorkflow = readFileSync(
  join(repo, ".github/workflows/evidence.yml"),
  "utf8",
);

const installedTools = (workflow: string): string[] => {
  const line = /^\s+install_args:\s*(.+)$/m.exec(workflow);
  return line?.[1]?.trim().split(/\s+/) ?? [];
};

describe("the evidence workflow installs the tools the integration tests call", () => {
  it("installs gator and promtool, so an integration evidence run finds them", () => {
    expect(installedTools(evidenceWorkflow)).toEqual(
      expect.arrayContaining(["gator", "promtool"]),
    );
  });
});
