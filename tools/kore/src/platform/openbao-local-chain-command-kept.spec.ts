import { describe, expect, test, vi } from "vitest";
import { runChainCommand } from "./openbao-local-chain-command.js";
import type { KeptWritten } from "./openbao-local-chain-way-back.js";
import type { WrittenPaths } from "./openbao-made-up-values.js";
import {
  commandDeps,
  memoryRecord,
  passingDeps,
} from "./openbao-local-chain-command.fixtures.js";

describe("runChainCommand with --apply: the kept list of written paths", () => {
  const kept: KeptWritten = {
    namespaceUid: "uid-openbao",
    paths: ["kore-workers/acme/made-up-payments"],
  };

  function seenBy(writeMadeUp: (written: WrittenPaths) => void) {
    return async (written: WrittenPaths) => {
      writeMadeUp(written);
      return { result: "written", message: "ok" };
    };
  }

  test("a kept store with a new start reads the listed path as written, so it writes nothing again", async () => {
    const writeMadeUp = vi.fn();
    const deps = commandDeps({
      openRecord: vi.fn(async () => memoryRecord(kept)),
      namespaces: {
        uidOf: async (name) => (name === "openbao" ? "uid-openbao" : undefined),
      },
      buildDeps: vi.fn(() => passingDeps({ writeMadeUp: seenBy(writeMadeUp) })),
    });

    await runChainCommand(["--apply"], deps);

    const [written] = writeMadeUp.mock.calls[0] as [WrittenPaths];
    expect(written.has("kore-workers/acme/made-up-payments")).toBe(true);
    expect(written.has("kore-workers/globex/made-up-payments")).toBe(false);
  });

  test("another uid on the openbao namespace drops the list, so every path is written again", async () => {
    const writeMadeUp = vi.fn();
    const record = memoryRecord(kept);
    const deps = commandDeps({
      openRecord: vi.fn(async () => record),
      namespaces: {
        uidOf: async (name) => (name === "openbao" ? "uid-other" : undefined),
      },
      buildDeps: vi.fn(() => passingDeps({ writeMadeUp: seenBy(writeMadeUp) })),
    });

    await runChainCommand(["--apply"], deps);

    const [written] = writeMadeUp.mock.calls[0] as [WrittenPaths];
    expect(written.has("kore-workers/acme/made-up-payments")).toBe(false);
    expect(record.keptWritten()).toBeUndefined();
  });

  test("with no namespace probe wired, the list is dropped, the safe side", async () => {
    const record = memoryRecord(kept);
    const deps = commandDeps({ openRecord: vi.fn(async () => record) });

    await runChainCommand(["--apply"], deps);

    expect(record.keptWritten()).toBeUndefined();
  });
});
