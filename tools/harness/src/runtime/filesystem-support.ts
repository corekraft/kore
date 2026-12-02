import type { Stats } from "node:fs";
import type { FileHandle, glob } from "node:fs/promises";
import type { Mock } from "vitest";
import { vi } from "vitest";

export function errnoError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

export function fakeStats(
  fields: { mtimeMs?: number; directory?: boolean } = {},
): Stats {
  return {
    mtimeMs: fields.mtimeMs ?? 0,
    isDirectory: () => fields.directory ?? false,
  } as unknown as Stats;
}

export interface FakeHandle {
  read: Mock<
    (
      buffer: Buffer,
      offset: number,
      length: number,
      position: number,
    ) => Promise<{ bytesRead: number }>
  >;
  stat: Mock<() => Promise<{ size: number }>>;
  close: Mock<() => Promise<void>>;
}

export function fakeHandle(content: string): FakeHandle {
  const bytes = Buffer.from(content);
  return {
    read: vi.fn((buffer, _offset, length, position) => {
      const copied = bytes.subarray(position, position + length);
      copied.copy(buffer, 0);
      return Promise.resolve({ bytesRead: copied.length });
    }),
    stat: vi.fn(() => Promise.resolve({ size: bytes.length })),
    close: vi.fn(() => Promise.resolve()),
  };
}

export function asFileHandle(handle: FakeHandle): FileHandle {
  return handle as unknown as FileHandle;
}

export function asGlob(paths: AsyncIterable<string>): ReturnType<typeof glob> {
  return paths as unknown as ReturnType<typeof glob>;
}
