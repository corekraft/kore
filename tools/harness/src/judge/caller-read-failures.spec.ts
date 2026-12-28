import { describe, expect, it, vi } from "vitest";
import {
  ACTS,
  depsOf,
  emfile,
  judge,
  refusal,
  shell,
  table,
} from "./caller-support.js";
import { requireJudge } from "./caller.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

const PROCESS_FIX = "If it fails again, run it on the Linux host.";

describe("what the role check says when it cannot read", () => {
  it.each([...ACTS, "land" as const])(
    "refuses to %s with the cause when a process cannot be read",
    async (act) => {
      const broken = table(shell, judge);
      broken.startValues = () => Promise.reject(emfile());

      const message = await refusal({ processes: broken }, act);

      expect(message).toContain(`Not allowed to ${act} this pull request`);
      expect(message).toContain(
        "the processes above this command cannot be read",
      );
      expect(message).toContain("Reading /proc/102/environ failed: EMFILE.");
      expect(message).not.toContain("no claude process");
    },
  );

  it.each([
    ["a process above", table(shell, undefined)],
    ["a claude start environment", table({ name: "claude" })],
  ])(
    "says how to read %s, not how to start a session",
    async (_case, processes) => {
      const message = await refusal({ processes });

      expect(message).toContain(PROCESS_FIX);
      expect(message).not.toContain("session spawn");
    },
  );
  it("refuses with the check failing, and its fix, for an error that is no file or process code", async () => {
    const broken = table(shell, judge);
    broken.startValues = () => Promise.reject(new TypeError("no entry"));

    const message = await refusal({ processes: broken }, "merge");

    expect(message).toBe(
      "Not allowed to merge this pull request: the check failed (no entry). Only a session with the role judge may. Rerun the command. If it fails again, report the message above to the one who started this session.",
    );
  });
  it("refuses with the check failing for a ledger read error that carries no file code", async () => {
    const deps = await depsOf();
    deps.fs.readLines = () => {
      throw new TypeError("bad ledger line");
    };

    const message = String(
      await requireJudge(deps, "merge").catch((thrown: unknown) => thrown),
    );

    expect(message).toContain("the check failed (bad ledger line).");
    expect(message).not.toContain("launch records cannot be read");
  });
  it("refuses with the check failing when the main checkout cannot be looked up", async () => {
    const deps = await depsOf();
    deps.fs.isDirectory = () => Promise.reject(new TypeError("no directory"));

    const error = await requireJudge(deps, "merge").catch(
      (thrown: unknown) => thrown,
    );

    expect((error as Error).message).toBe(
      "Not allowed to merge this pull request: the check failed (no directory). Only a session with the role judge may. Rerun the command. If it fails again, report the message above to the one who started this session.",
    );
  });
});
