import { describe, expect, it } from "vitest";
import { declarationCommands } from "./judge-declaration-command.js";

describe("harness judge declaration's help says staged-release is accepted only while its flag is on", () => {
  it("names the judge-staged-release flag as the condition for staged-release", () => {
    const help = declarationCommands["declaration"]?.help;
    expect(help?.purpose).toContain(
      "staged-release while the judge-staged-release flag is on in the local overlay",
    );
  });

  it("lists the read of the judge-staged-release flag in its effects", () => {
    const help = declarationCommands["declaration"]?.help;
    expect(help?.effects.detail).toContain(
      "reads the local overlay's judge-staged-release flag in the main checkout",
    );
  });
});
