import { describe, expect, it } from "vitest";
import {
  EXIT_NOT_RUN,
  EXIT_REFUSED,
  EXIT_USAGE,
  HEAVY_LOCK_NAME,
  HEAVY_LOCK_WAIT_SECONDS,
  HELD_MARK,
  expansionRefusal,
  heavyRunTail,
  joinWords,
  lockFolderOf,
  wrapperRefusal,
} from "./index.js";

describe("the heavy barrel", () => {
  it("names the shared heavy lock file and its default wait", () => {
    expect(HEAVY_LOCK_NAME).toBe("heavy.lock");
    expect(HEAVY_LOCK_WAIT_SECONDS).toBe(3600);
  });

  it("gives each refusal and not-run outcome its own exit code", () => {
    expect([EXIT_USAGE, EXIT_REFUSED, EXIT_NOT_RUN]).toEqual([64, 77, 75]);
    expect(HELD_MARK).toBe("KORE_HEAVY_LOCK_HELD");
  });

  it("gives the words after the separator of a heavy run", () => {
    expect(
      heavyRunTail(["harness", "harness", "heavy-run", "--", "npm", "test"]),
    ).toEqual(["npm", "test"]);
  });

  it("refuses a wrapper and an expansion, and quotes a word with a space", () => {
    expect(wrapperRefusal(["bash", "-c", "x"])).toMatch(/Instead/);
    expect(expansionRefusal(["rm", "$TARGET"])).toMatch(/shell expansion/);
    expect(joinWords(["echo", "a b"])).toBe("echo 'a b'");
  });

  it("puts the lock folder under the home folder", () => {
    expect(lockFolderOf("/home/agent")).toBe("/home/agent/lanes");
  });
});
