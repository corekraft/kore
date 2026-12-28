import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { fetchWithin, stopChild } from "./testing/bounded-wait.ts";

const fixture = (name: string) => fileURLToPath(new URL(`./testing/fixtures/${name}`, import.meta.url));

async function resolvesWithin<T>(work: Promise<T>, limitMs: number, failure: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(failure)), limitMs);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

test("stopping a child that already exited returns at once", async () => {
  const child = spawn(process.execPath, ["--experimental-strip-types", fixture("exit-now.ts")], { stdio: "ignore" });
  await once(child, "exit");
  await resolvesWithin(stopChild(child), 2000, "stopChild waited for an exit that had already happened");
});

test("stopping a running child ends it", async () => {
  const child = spawn(process.execPath, ["--experimental-strip-types", fixture("run-forever.ts")], { stdio: "ignore" });
  await resolvesWithin(stopChild(child), 5000, "stopChild did not end a running child");
  assert.equal(child.signalCode, "SIGTERM");
});

test("a request that gets no answer fails within its limit and names the address", async () => {
  const silent = createServer(() => undefined);
  silent.listen(0, "127.0.0.1");
  await once(silent, "listening");
  const address = silent.address();
  assert.ok(address && typeof address !== "string");
  const { port } = address;
  try {
    await assert.rejects(
      resolvesWithin(fetchWithin(`http://127.0.0.1:${port}/`, {}, 500), 5000, "fetchWithin waited with no end"),
      /No answer from http:\/\/127\.0\.0\.1:\d+\/ within 500ms\. Check that a server listens at that address/,
    );
  } finally {
    silent.closeAllConnections();
    await new Promise<void>((resolve) => silent.close(() => resolve()));
  }
});
