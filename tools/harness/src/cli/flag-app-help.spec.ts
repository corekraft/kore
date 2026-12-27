import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { commandView, renderText } from "../help/index.js";
import { flagApp } from "./flag-app-command.js";
import { flagAppHelp } from "./flag-app-help.js";

const FIXTURE = join(import.meta.dirname, "flag-app-help.fixture.txt");

describe("the help that flag app prints", () => {
  it("prints byte for byte the help that flag app --help printed on main", () => {
    const printed = renderText(commandView("flag app", flagApp, flagApp.help));
    expect(printed).toBe(readFileSync(FIXTURE, "utf8"));
  });

  it("takes its help record from the flag app help module", () => {
    expect(flagApp.help).toBe(flagAppHelp);
  });
});
