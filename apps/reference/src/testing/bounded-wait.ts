import type { ChildProcess } from "node:child_process";
import { once } from "node:events";

export async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  await exited;
}

export async function fetchWithin(url: string, init: RequestInit = {}, limitMs = 5000): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(limitMs) });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError")
      throw new Error(`No answer from ${url} within ${limitMs}ms. Check that a server listens at that address, or pass a longer limit to fetchWithin.`, { cause: error });
    throw error;
  }
}
