import { describe, expect, it } from "vitest";
import { declarationCommands } from "./judge-declaration-command.js";
import { prCommands } from "./pr-commands.js";

describe("pr open's --pattern help says staged-release is refused while its flag is off", () => {
  it("names staged-release with the judge-staged-release flag condition", () => {
    const help = prCommands["open"]?.help;
    expect(help?.flags?.["pattern"]).toContain(
      "staged-release, which is refused while the judge-staged-release flag is off in the local overlay",
    );
  });
});

describe("harness judge declaration's help says staged-release is accepted only while its flag is on", () => {
  it("names the judge-staged-release flag as the condition for staged-release", () => {
    const help = declarationCommands["declaration"]?.help;
    expect(help?.purpose).toContain(
      "staged-release while the judge-staged-release flag is on in the local overlay",
    );
  });
});
