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

const stepBlock = (text: string, name: string): string =>
  text
    .split(/^(?=      - name: )/m)
    .find((block) => block.split("\n", 1)[0] === `      - name: ${name}`) ?? "";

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

describe("the integration tier installs the secret scanner its specs call", () => {
  it.each(["integration.yml", "nightly.yml"])(
    "installs trufflehog wherever %s installs the tools of a tier",
    (file) => {
      const tiers = workflow(file)
        .split("\n")
        .filter((line) => line.includes("install_args: node npm opa "));

      expect(tiers).not.toEqual([]);
      expect(tiers.filter((line) => !line.includes(" trufflehog"))).toEqual([]);
    },
  );

  it("starts both integration jobs when a pull request changes the rule file, so those specs run", () => {
    const shared = /shared='([^']+)'/.exec(workflow("integration.yml"))?.[1];

    expect("tools/image-secret-scan/rules.yaml").toMatch(
      new RegExp(shared ?? "(?!)"),
    );
  });
});

describe("the evidence workflow installs the kore dependencies in every run", () => {
  it("installs the tools/kore dependencies without install scripts, on every pull request, before the evidence is written", () => {
    const text = workflow("evidence.yml");
    const install = stepBlock(text, "Install kore dependencies");
    expect(install).toMatch(/^\s+run: npm ci --prefix tools\/kore --ignore-scripts$/m);
    expect(install).not.toMatch(/^\s+if:/m);
    expect(text.indexOf("      - name: Install kore dependencies\n")).toBeLessThan(
      text.indexOf("      - name: Write the evidence\n"),
    );
  });

  it("leaves the contract profile's step to build the kore CLI, without a second install", () => {
    const contract = stepBlock(workflow("evidence.yml"), "Build the kore CLI for a contract profile");
    expect(contract).toMatch(/^\s+if: steps\.pull\.outputs\.contract == 'true'$/m);
    expect(contract).toMatch(/npm --prefix tools\/kore run build/);
    expect(contract).not.toMatch(/npm ci/);
  });
});

describe("the evidence workflow points the harness launcher at the bundle built from main", () => {
  const BUNDLE = "${{ github.workspace }}/skills/bin/harness.mjs";

  it("sets KORE_HARNESS_BUNDLE on the step that writes the evidence, so a command in a clean checkout finds a bundle", () => {
    const write = stepBlock(workflow("evidence.yml"), "Write the evidence");
    expect(write).toMatch(
      new RegExp(`^        env:\\n          KORE_HARNESS_BUNDLE: ${BUNDLE.replace(/[$.{}]/g, "\\$&")}$`, "m"),
    );
  });

  it("builds the bundle from main before the step that writes the evidence", () => {
    const text = workflow("evidence.yml");
    expect(text.indexOf("      - name: Build harness bundle from main\n")).toBeGreaterThan(-1);
    expect(text.indexOf("      - name: Build harness bundle from main\n")).toBeLessThan(
      text.indexOf("      - name: Write the evidence\n"),
    );
  });

  it("keeps the variable out of the job env block", () => {
    const job = workflow("evidence.yml").split("    steps:\n")[0] ?? "";
    expect(job).not.toMatch(/KORE_HARNESS_BUNDLE/);
  });
});
