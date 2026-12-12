import { existsSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
  PEM,
  read,
  removeScratch,
  runWizard,
  sandbox,
} from "./identities-wizard-support.js";

afterEach(removeScratch);

const readerAnswers = (pem: string): string[] => [
  "",
  "y",
  "4242",
  "y",
  pem,
  "y",
  "8080",
  "y",
];

describe("identities wizard --reader", () => {
  it("creates only the kore-reader App, in four stages, and stores its three items", () => {
    const box = sandbox();
    const result = runWizard(
      box,
      ["--reader"],
      `${readerAnswers(box.pem).join("\n")}\n`,
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Stage 4/4");
    expect(result.stdout).toContain(
      "Install the kore-reader App on kore and undercurrent only",
    );
    expect(result.stdout).toContain(
      "Choose Only select repositories, pick kore and undercurrent, and click Install.",
    );
    const stdin = read(box.securityStdin);
    const b64 = Buffer.from(PEM).toString("base64");
    expect(stdin).toContain("-s kore.reader.app-id -a kore -w 4242");
    expect(stdin).toContain("-s kore.reader.installation-id -a kore -w 8080");
    expect(stdin).toContain(`-s kore.reader.private-key -a kore -w ${b64}`);
    expect(stdin).not.toMatch(
      /-s kore\.(writer|reviewer|orchestrator|judge)\./,
    );
    expect(`${result.stdout}${result.stderr}`).not.toContain(b64);
  });

  it("says in a dry run what it would store, and creates nothing", () => {
    const box = sandbox();
    const result = runWizard(box, ["--reader", "--dry-run"], "");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Stage 4/4");
    for (const item of [
      "kore.reader.app-id",
      "kore.reader.installation-id",
      "kore.reader.private-key",
    ]) {
      expect(result.stdout).toContain(`would store keychain item ${item}`);
    }
    expect(existsSync(box.calls)).toBe(false);
    expect(readdirSync(box.cwd)).toEqual([]);
  });

  it("refuses to run beside --transfer, and runs nothing", () => {
    const box = sandbox();
    const result = runWizard(
      box,
      ["--reader", "--transfer", "agent@kore-agents"],
      "",
    );

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(
      "--reader sets up the kore-reader App only, so it cannot go with --transfer or --judge.",
    );
    expect(existsSync(box.calls)).toBe(false);
  });
});
