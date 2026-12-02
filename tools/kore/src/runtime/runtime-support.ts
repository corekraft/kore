import type { FileHandle } from "node:fs/promises";
import { vi } from "vitest";
import type { Runner } from "./runner.js";

export type Run = Runner["run"];

export function fakeRunner(
  reply: Run = async () => ({ stdout: "", stderr: "", code: 0 }),
) {
  const run = vi.fn<Run>(reply);
  return { runner: { run } as Runner, run };
}

export function fakeHandle() {
  const close = vi.fn<() => Promise<void>>(async () => undefined);
  const writeFile = vi.fn<(data: string) => Promise<void>>(
    async () => undefined,
  );
  const methods: Pick<FileHandle, "close" | "writeFile"> = { close, writeFile };
  return { close, writeFile, handle: methods as FileHandle };
}

export type FakeHandle = ReturnType<typeof fakeHandle>;

export function systemError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}
