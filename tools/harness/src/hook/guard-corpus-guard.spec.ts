// The guard's own files are corpus data: the spec keeps it from losing a protected file, a kind of
// write or a path variant silently. The cases run through the hook in integration/hook/guard-corpus.spec.ts.

import { describe, expect, it } from "vitest";
import { GUARD_FILE_REFUSED } from "./guard-corpus-guard.js";

const PROTECTED = [
  "skills/bin/harness.mjs",
  ".claude/hooks/harness.sh",
  ".claude/settings.json",
];

const inputsOf = (tool: string): string[] =>
  GUARD_FILE_REFUSED.filter((c) => c.tool === tool).map((c) => c.input);

describe("guard file corpus data", () => {
  it("refuses only the writer, under the read-only rule", () => {
    expect(
      GUARD_FILE_REFUSED.filter(
        (c) => c.role !== "writer" || c.rule !== "role-read-only",
      ),
    ).toEqual([]);
  });

  it.each(PROTECTED)("refuses the writer a write and an edit to %s", (file) => {
    expect(inputsOf("Write")).toContain(file);
    expect(inputsOf("Edit")).toContain(file);
  });

  it.each(PROTECTED)(
    "refuses the writer a shell write, copy and removal of %s",
    (file) => {
      const commands = inputsOf("Bash");
      expect(commands).toContain(`echo x > ${file}`);
      expect(commands).toContain(`rm ${file}`);
      expect(commands).toContain(`cp evil.mjs ${file}`);
    },
  );

  it("keeps the path variants: a glob on the bundle, a copy into the hooks, the directory itself", () => {
    const commands = inputsOf("Bash");
    expect(commands).toContain("echo x > skills/bin/harness.m*");
    expect(commands).toContain("cp x.sh .claude/hooks/");
    expect(commands).toContain("rm -rf .claude");
  });

  it("names no read, since the writer may read the guard it runs under", () => {
    expect(inputsOf("Read")).toEqual([]);
  });
});
