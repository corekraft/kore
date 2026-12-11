import { describe, expect, it } from "vitest";
import { outcomeCommands } from "./outcome-commands.js";

describe("outcome record help for --run", () => {
  it("says --run names the shared run of a flag live run, and that a record without it is unchanged", () => {
    const run = outcomeCommands["record"]?.help.flags["run"] ?? "";
    expect(run).toContain("shared run of a flag live run");
    expect(run).toContain("--kind verification and --source live-run");
    expect(run).toContain("Without it, the record is unchanged");
  });
});

describe("outcome record help for --path", () => {
  it("says the build and wiring are read from the checkout the record is written in, not from the proof run", () => {
    const path = outcomeCommands["record"]?.help.flags["path"] ?? "";
    expect(path).toContain(
      "read from the checkout the record is written in: its HEAD commit",
    );
    expect(path).toContain("its overlay for the environment");
    expect(path).not.toContain("ran on");
  });

  it("says the flag live-run example needs --path while proof-provenance is on, since its help cannot read the flag", () => {
    const shows = outcomeCommands["record"]?.help.examples[1]?.shows ?? "";
    expect(shows).toContain(
      "While the local overlay turns proof-provenance on, add --path <flagged path>",
    );
  });
});
