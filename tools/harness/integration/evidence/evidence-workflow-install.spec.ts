import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const workflow = (file: string): string =>
  readFileSync(join(repo, ".github/workflows", file), "utf8");

const installedTools = (text: string): string[] => {
  const line = /^\s+install_args:\s*(.+)$/m.exec(text);
  return line?.[1]?.trim().split(/\s+/) ?? [];
};

describe("the evidence workflow installs the tools the integration tests call", () => {
  it("installs every tool the integration workflow installs for its tests, so an integration evidence run finds them", () => {
    expect(installedTools(workflow("evidence.yml"))).toEqual(
      expect.arrayContaining(installedTools(workflow("integration.yml"))),
    );
  });

  it("installs trufflehog, which the secret scan calls", () => {
    expect(installedTools(workflow("evidence.yml"))).toContain("trufflehog");
  });
});
