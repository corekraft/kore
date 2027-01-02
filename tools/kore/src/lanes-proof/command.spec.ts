import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { lanesProofCommand } from "./command.js";

test("the command refuses an action it does not know, and names the actions it has", async () => {
  const run = vi.fn();
  const runner = { run } as unknown as Runner;
  await expect(
    lanesProofCommand({ action: "start", repository: { root: "/work/kore" }, runner }),
  ).rejects.toThrow(
    'No action named "start". Run `kore lanes-proof up`, `kore lanes-proof down`, `kore lanes-proof token` or `kore lanes-proof record --calls <json list>`.',
  );
  expect(run).not.toHaveBeenCalled();
});

test("the command refuses token with no scopes, and runs no identity call", async () => {
  const run = vi.fn();
  const runner = { run } as unknown as Runner;
  await expect(
    lanesProofCommand({
      action: "token",
      repository: { root: "/work/kore" },
      runner,
      parsed: { positional: [], flags: new Map() },
    }),
  ).rejects.toThrow("No scopes were given.");
  expect(run).not.toHaveBeenCalled();
});
