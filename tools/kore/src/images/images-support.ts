import { createHash, randomBytes, type Hash } from "node:crypto";
import { connect, type TLSSocket } from "node:tls";
import { vi, type MockedFunction } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner, RunResult } from "../runtime/index.js";

export function fakeRunner(
  stdout: (args: readonly string[]) => string = () => "",
): { runner: Runner; run: MockedFunction<Runner["run"]> } {
  const run = vi.fn<Runner["run"]>(
    async (_command, args): Promise<RunResult> => ({
      stdout: stdout(args),
      stderr: "",
      code: 0,
    }),
  );
  return { runner: { run }, run };
}

export function fakeRepository(
  environment: Record<string, unknown> = {},
  root = "/repo",
): Repository {
  return asFake<Repository>({
    root,
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext: "k3d-kore-local",
      ...environment,
    },
  });
}

export type SocketReply =
  { data: string } | { error: Error } | { close: true } | { silent: true };

export interface FakeSocket {
  once: ReturnType<typeof vi.fn>;
  write: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}

export function fakeSocket(reply: SocketReply): FakeSocket {
  const socket: FakeSocket = {
    once: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
      if (event === "secureConnect" && "data" in reply) {
        queueMicrotask(() => listener());
      } else if (event === "data" && "data" in reply) {
        queueMicrotask(() => listener(Buffer.from(reply.data)));
      } else if (event === "error" && "error" in reply) {
        queueMicrotask(() => listener(reply.error));
      } else if (event === "close" && "close" in reply) {
        queueMicrotask(() => listener());
      }
      return socket;
    }),
    write: vi.fn(() => true),
    destroy: vi.fn(),
  };
  return socket;
}

export function connectTo(...sockets: FakeSocket[]): void {
  for (const socket of sockets) {
    vi.mocked(connect).mockReturnValueOnce(asFake<TLSSocket>(socket));
  }
}

export function fakeSha1(): void {
  vi.mocked(createHash).mockImplementation(() => {
    let text = "";
    const hash = {
      update: (value: string) => {
        text = value;
        return hash;
      },
      digest: () => `sha:${text}`,
    };
    return asFake<Hash>(hash);
  });
}

export function fixedPasswords(push: string, read: string): void {
  vi.mocked(randomBytes)
    .mockImplementationOnce(() => asFake<Buffer>({ toString: () => push }))
    .mockImplementationOnce(() => asFake<Buffer>({ toString: () => read }));
}

export interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string };
  data?: Record<string, string>;
}

const decode = (value: string | undefined): string =>
  Buffer.from(value ?? "", "base64").toString("utf8");

export function appliedItems(
  calls: readonly (readonly unknown[])[],
): Manifest[] {
  const apply = calls.find((call) => (call[1] as string[]).includes("apply"));
  if (apply === undefined) {
    throw new Error("no apply call was made");
  }
  const list = JSON.parse((apply[2] as { input: string }).input) as {
    items: Manifest[];
  };
  return list.items;
}

export function secretData(
  items: Manifest[],
  name: string,
): Record<string, string> {
  const secret = items.find((item) => item.metadata.name === name);
  return Object.fromEntries(
    Object.entries(secret?.data ?? {}).map(([key, value]) => [
      key,
      decode(value),
    ]),
  );
}

export function asFake<T>(fake: unknown): T {
  return fake as T;
}
