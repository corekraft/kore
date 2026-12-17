import { expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { craneRegistryPort } from "./bump-checklist-registry-crane.js";

const digest = `sha256:${"b".repeat(64)}`;
const reference = `vps.registry.example/checkout@${digest}`;

function runnerReplying(stdout: string) {
  return {
    run: vi.fn(async () => ({ stdout, stderr: "", code: 0 })),
  } satisfies Runner & Record<string, unknown>;
}

function runnerFailing(error: Error) {
  return {
    run: vi.fn(async () => {
      throw error;
    }),
  } satisfies Runner & Record<string, unknown>;
}

function craneExit(stderr: string) {
  return new CommandError("crane", ["digest", reference], {
    stdout: "",
    stderr,
    code: 1,
  });
}

test("holds the digest when crane reads back the digest the reference names", async () => {
  const runner = runnerReplying(`${digest}\n`);
  expect(await craneRegistryPort(runner).holdsDigest(reference)).toBe(true);
  expect(runner.run).toHaveBeenCalledWith("crane", ["digest", reference]);
});

test("does not hold the digest when the registry reads back a different digest", async () => {
  const other = `sha256:${"c".repeat(64)}`;
  expect(
    await craneRegistryPort(runnerReplying(`${other}\n`)).holdsDigest(
      reference,
    ),
  ).toBe(false);
});

test("does not hold the digest when the registry reports the manifest as unknown", async () => {
  const runner = runnerFailing(craneExit("MANIFEST_UNKNOWN: manifest unknown"));
  expect(await craneRegistryPort(runner).holdsDigest(reference)).toBe(false);
});

test("refuses with an error naming the registry-holds-digest item when crane fails for another reason", async () => {
  const runner = runnerFailing(
    craneExit("unauthorized: authentication required"),
  );
  await expect(
    craneRegistryPort(runner).holdsDigest(reference),
  ).rejects.toThrow(/registry-holds-digest.*crane.*unauthorized/);
});

test("refuses with an error naming the registry-holds-digest item when crane cannot run", async () => {
  const runner = runnerFailing(new Error("spawn crane ENOENT"));
  await expect(
    craneRegistryPort(runner).holdsDigest(reference),
  ).rejects.toThrow(/registry-holds-digest.*crane.*ENOENT/);
});

test("passes a digest reference that carries shell characters as one argument, and runs crane with no shell", async () => {
  const hostile = `${reference}$(touch /tmp/owned)`;
  const runner = runnerReplying(`${digest}\n`);
  await craneRegistryPort(runner).holdsDigest(hostile);
  expect(runner.run).toHaveBeenCalledTimes(1);
  expect(runner.run).toHaveBeenCalledWith("crane", ["digest", hostile]);
});
