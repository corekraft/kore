import { describe, expect, it } from "vitest";
import { approveCommands } from "./judge-approve-command.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { queueMergeHelp } from "./queue-merge-help.js";

const COMMANDS = [
  ["judge merge", mergeCommands["merge"]?.help],
  ["judge approve", approveCommands["approve"]?.help],
  ["judge send-back", mergeCommands["send-back"]?.help],
  ["queue merge", queueMergeHelp],
] as const;

describe("the help of the commands that check the role of their session", () => {
  it.each(COMMANDS)(
    "%s says what the check does with its flag off",
    (_name, help) => {
      expect(help?.purpose).toContain(
        "With that flag off, the check refuses no role: it writes what it would say to stderr and to the ledger. With that flag on or off, it refuses outside a checkout.",
      );
    },
  );

  it.each(COMMANDS)("%s says that macOS is not supported", (_name, help) => {
    expect(help?.purpose).toContain(
      "With that flag on, macOS is not supported until a source with clear boundaries is proven.",
    );
  });
});
