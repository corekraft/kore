import { describe, expect, it } from "vitest";
import { auditDeclaration, movedDeclaration } from "./declaration-audit.js";

const RELEASE = "infra/environments/nonprod/services/undercurrent.release.json";
const body = (...lines: string[]) => lines.join("\n");
const STAGED = body(
  "Prod render: byte-identical",
  `Revert: ${RELEASE}`,
  "Safety pattern: staged-release",
);

describe("auditDeclaration refuses staged-release while judge-staged-release is off", () => {
  it("fails the CI declaration audit for staged-release with the flag off, naming the flag", () => {
    expect(auditDeclaration(STAGED)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("judge-staged-release"),
    });
  });

  it("passes the CI declaration audit for staged-release with the flag on", () => {
    expect(auditDeclaration(STAGED, false, false, true)).toEqual({ ok: true });
  });
});

describe("movedDeclaration refuses to print a moved staged-release line while the flag is off", () => {
  it("fails the move with the flag off, so no moved body is printed", () => {
    const misplaced = body(
      "Safety pattern: staged-release",
      "Prod render: byte-identical",
      `Revert: ${RELEASE}`,
    );
    expect(movedDeclaration(misplaced)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("judge-staged-release"),
    });
  });
});
