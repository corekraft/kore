import { describe, expect, it } from "vitest";
import { prCommands } from "./pr-commands.js";

describe("pr open's --pattern help says staged-release is refused while its flag is off", () => {
  it("names staged-release with the judge-staged-release flag condition", () => {
    const help = prCommands["open"]?.help;
    expect(help?.flags?.["pattern"]).toContain(
      "staged-release, which is refused while the judge-staged-release flag is off in the local overlay",
    );
  });
});
