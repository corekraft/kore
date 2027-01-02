import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { lanesProofToken } from "./token.js";

test("token refuses a call with no scopes, and names the command that gives one", async () => {
  const run = vi.fn();
  const runner = { run } as unknown as Runner;
  await expect(lanesProofToken({ runner, scopes: " " })).rejects.toThrow(
    "No scopes were given. Run `kore lanes-proof token --scopes read` to get a token that holds the scope read.",
  );
  expect(run).not.toHaveBeenCalled();
});

test("token returns the answer of the identity mock, for the scopes it was given", async () => {
  const run = vi.fn(async () => ({ stdout: "header.payload.signature\n", stderr: "", code: 0 }));
  const runner = { run } as unknown as Runner;
  await expect(lanesProofToken({ runner, scopes: "read" })).resolves.toBe("header.payload.signature");
  expect(run).toHaveBeenCalledWith("curl", expect.arrayContaining(["http://127.0.0.1:18081/token?scope=read"]));
});
