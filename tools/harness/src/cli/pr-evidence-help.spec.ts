import { describe, expect, it } from "vitest";
import { prEvidenceCommand } from "./pr-evidence-command.js";

const prEvidenceHelp = prEvidenceCommand.help;

function refusalOf(code: number): string {
  return prEvidenceHelp.exits.find((exit) => exit.code === code)?.meaning ?? "";
}

describe("pr evidence's help record, for the throwaway admin password", () => {
  it("says that the two renders of one overlay comparison share one throwaway admin password, on stdin, when the built CLI takes the flag", () => {
    expect(prEvidenceHelp.purpose).toMatch(/throwaway admin password/);
    expect(prEvidenceHelp.purpose).toMatch(/--throwaway-admin-password-stdin/);
    expect(prEvidenceHelp.purpose).toMatch(/on stdin, never on argv or disk/);
  });

  it("says that a run whose built CLI takes no password states so, since a random admin password can make the renders differ", () => {
    expect(prEvidenceHelp.purpose).toMatch(/no throwaway admin password/);
    expect(prEvidenceHelp.purpose).toMatch(/can make the renders differ/);
  });

  it("says that the merge base installs and builds tools/harness only when its lock file is there", () => {
    expect(prEvidenceHelp.purpose).toMatch(
      /only when the merge base has tools\/harness\/package-lock\.json/,
    );
    expect(prEvidenceHelp.effects.detail).toMatch(
      /only when the merge base has tools\/harness\/package-lock\.json/,
    );
  });

  it("lists a merge base whose tree git cannot read under the refusals before posting, not before anything ran", () => {
    const meaning = refusalOf(1);
    const unreadable = meaning.indexOf("whose tree git cannot read");
    expect(unreadable).toBeGreaterThan(-1);
    expect(meaning).toContain(
      "a merge base whose tree git cannot read, which fails after the --run commands ran at the head and before pr evidence checks out the merge base for the named tests",
    );
    expect(unreadable).toBeGreaterThan(
      meaning.indexOf("Refused before posting"),
    );
  });

  it("says that a built CLI which cannot print its usage stops the contract render with an error that names the rebuild, and posts nothing", () => {
    expect(refusalOf(1)).toMatch(/cannot print its usage/);
    expect(refusalOf(1)).toMatch(/npm --prefix tools\/kore run build/);
    expect(refusalOf(1)).toMatch(/Refused before posting/);
  });
});

describe("pr evidence's help record, for the test files it applies at the merge base", () => {
  it("says that a Kotlin test file under a src/test directory counts as a test file at the merge base", () => {
    expect(prEvidenceHelp.flags.test).toMatch(/src\/test\//);
  });

  it("names the Kotlin file names that count as test files at the merge base", () => {
    expect(prEvidenceHelp.flags.test).toMatch(
      /\*Test\.kt, \*Tests\.kt or \*Spec\.kt/,
    );
  });
});

describe("pr evidence's help record, for the writer's author line", () => {
  it("says that a refusal of the arguments or of the signer changes nothing on this host", () => {
    expect(prEvidenceHelp.effects.detail).toMatch(
      /a refusal of the arguments or of the signer changes nothing/,
    );
    expect(prEvidenceHelp.effects.detail).not.toMatch(
      /a refusal made on this host changes nothing/,
    );
  });

  it("says that a stop on this host after the author line is written keeps that line in the body, naming a failed dispatch and a run that does not appear or finish", () => {
    expect(prEvidenceHelp.effects.detail).toMatch(
      /a stop on this host after the author line is written, such as a failed gh workflow run, a run that never appears or a run that does not finish, keeps that line in the body/,
    );
  });

  it("says in its exits that a stop after the author line is written exits 1 and keeps the line in the body", () => {
    expect(refusalOf(1)).toMatch(
      /With evidence-on-actions on, a stop after the author line is written, a failed gh workflow run, a run that never appears or a run that does not finish, also exits 1, and that line stays in the body/,
    );
  });
});

describe("pr evidence's help record, for a run that ran no test", () => {
  it("says that exit 0 needs a test to have run, and lists the exit 1 of the flag under code 1", () => {
    expect(refusalOf(0)).toContain(
      "every --run command exited 0 and, with evidence-no-test-fails on, no --run command or named test ran no test",
    );
    expect(refusalOf(0)).not.toContain("exits 1");
    expect(refusalOf(1)).toContain(
      "With evidence-no-test-fails on, a --run command or named test that ran no test is still posted, with a failure status, and the run exits 1.",
    );
  });
});
