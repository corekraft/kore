import { expect, test, vi } from "vitest";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";
import { askChecklistTool } from "./bump-checklist-tool.js";

const on = { features: { "app-delivery-bump-checklist": true } };
const off = { features: { "app-delivery-bump-checklist": false } };
const stderr = "unauthorized: authentication required";

function runnerReplying(stdout: string) {
  return {
    run: vi.fn(async () => ({ stdout, stderr: "", code: 0 })),
  } satisfies Runner & Record<string, unknown>;
}

function runnerExiting(error: Error) {
  return {
    run: vi.fn(async () => {
      throw error;
    }),
  } satisfies Runner & Record<string, unknown>;
}

test("answers yes with what the tool printed when the tool exits zero", async () => {
  const runner = runnerReplying("sha256:abc\n");
  expect(
    await askChecklistTool(on, runner, "registry-holds-digest", {
      command: "crane",
      args: ["digest", "x"],
      isNoAnswer: () => true,
    }),
  ).toEqual({ answered: true, stdout: "sha256:abc\n" });
});

test("answers no when the tool exits non-zero and the caller counts that exit as a no", async () => {
  const runner = runnerExiting(
    new CommandError("cosign", ["verify"], { stdout: "", stderr, code: 1 }),
  );
  expect(
    await askChecklistTool(on, runner, "signature-and-attestations", {
      command: "cosign",
      args: ["verify"],
      isNoAnswer: () => true,
    }),
  ).toEqual({ answered: false });
});

test("refuses with an error naming the item and the tool when the tool exits non-zero for a reason that is not a no", async () => {
  const runner = runnerExiting(
    new CommandError("crane", ["digest", "x"], { stdout: "", stderr, code: 1 }),
  );
  await expect(
    askChecklistTool(on, runner, "registry-holds-digest", {
      command: "crane",
      args: ["digest", "x"],
      isNoAnswer: () => false,
    }),
  ).rejects.toThrow(/registry-holds-digest.*crane.*unauthorized/);
});

test("refuses with an error naming the item and the tool when the tool cannot start", async () => {
  const runner = runnerExiting(new Error("spawn cosign ENOENT"));
  await expect(
    askChecklistTool(on, runner, "signature-and-attestations", {
      command: "cosign",
      args: ["verify"],
      isNoAnswer: () => true,
    }),
  ).rejects.toThrow(/signature-and-attestations.*cosign.*ENOENT/);
});

test("refuses with an error naming the item when the tool times out, even when the caller counts exits as no", async () => {
  const runner = runnerExiting(
    new CommandTimeoutError(
      "cosign",
      ["verify"],
      { stdout: "", stderr: "", code: 1 },
      1000,
      true,
    ),
  );
  await expect(
    askChecklistTool(on, runner, "signature-and-attestations", {
      command: "cosign",
      args: ["verify"],
      isNoAnswer: () => true,
    }),
  ).rejects.toThrow(/signature-and-attestations.*cosign/);
});

test("refuses with an error naming app-delivery-bump-checklist and runs no tool while that flag is off", async () => {
  const runner = runnerReplying("");
  await expect(
    askChecklistTool(off, runner, "registry-holds-digest", {
      command: "crane",
      args: ["digest", "x"],
      isNoAnswer: () => true,
    }),
  ).rejects.toThrow(/app-delivery-bump-checklist.*registry-holds-digest/);
  expect(runner.run).not.toHaveBeenCalled();
});
