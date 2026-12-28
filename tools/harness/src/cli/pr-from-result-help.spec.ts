import { expect, it } from "vitest";
import { fromResultHelp } from "./pr-from-result-help.js";

it("documents a success exit and a refused step, each with its meaning", () => {
  expect(fromResultHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
  expect(fromResultHelp.exits[1]?.meaning).toContain(
    "a secret found by the scan",
  );
});

it("documents the sandbox run option as required, with the name it accepts", () => {
  expect(fromResultHelp.flags["sandbox-run"]).toContain("Required.");
  expect(fromResultHelp.flags["sandbox-run"]).toContain(
    "lower-case letters, digits and hyphens, at most 63 characters",
  );
});

it("names the flag that turns the command on", () => {
  expect(fromResultHelp.purpose).toContain("the flag pr-from-result");
});

it("says that without --digest it stops after the unpack and changes only the worktree", () => {
  expect(fromResultHelp.flags["digest"]).toContain(
    "Without it, the command stops after the unpack",
  );
  expect(fromResultHelp.effects.detail).toContain(
    "Without --digest it changes only the worktree",
  );
});

it("runs no script and no commit hook of the result, and writes no evidence", () => {
  expect(fromResultHelp.effects.detail).toContain(
    "runs no script and no commit hook of the result on this host",
  );
  expect(fromResultHelp.purpose).toContain("It writes no evidence");
  expect(fromResultHelp.seeAlso).toEqual(["pr open", "pr check"]);
});
