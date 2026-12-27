import { expect, test, vi } from "vitest";
import { memoryStore, type AttachmentRecord } from "../kore-api/index.js";
import type { CommandContext } from "./context.js";
import { serviceCommand } from "./commands-product.js";

const base: AttachmentRecord = {
  member: "orders",
  memberKind: "service",
  environment: "local",
  product: "flags",
  state: "attached",
  withdrawWanted: false,
};

function serviceContext(
  features: Record<string, boolean>,
  positional: string[],
): CommandContext {
  return {
    command: "service",
    action: "status",
    parsed: { positional, flags: new Map() },
    repository: { environment: { name: "local", features } },
    environmentName: "local",
  } as unknown as CommandContext;
}

async function runCapturingStdout(
  run: () => Promise<number>,
): Promise<{ code: number; text: string }> {
  const write = vi
    .spyOn(process.stdout, "write")
    .mockImplementation(() => true);
  try {
    const code = await run();
    return {
      code,
      text: write.mock.calls.map((call) => String(call[0])).join(""),
    };
  } finally {
    write.mockRestore();
  }
}

test("kore service status prints that attachment is off and exits 0 while kore-api-attachment is off", async () => {
  const { code, text } = await runCapturingStdout(() =>
    serviceCommand(serviceContext({}, ["orders"]), memoryStore()),
  );
  expect(code).toBe(0);
  expect(text).toContain("Attachment is off");
  expect(text).toContain("kore-api-attachment");
});

test("kore service status prints the attachment rows of the named service as JSON while kore-api-attachment is on", async () => {
  const store = memoryStore();
  await store.put(base);
  await store.put({ ...base, member: "billing", state: "failed" });
  const { code, text } = await runCapturingStdout(() =>
    serviceCommand(
      serviceContext({ "kore-api-attachment": true }, ["orders"]),
      store,
    ),
  );
  expect(code).toBe(0);
  expect(JSON.parse(text)).toEqual([
    { product: "flags", environment: "local", state: "attached", domain: null },
  ]);
});

test("kore service status waits for the rows of the async store before it reads them", async () => {
  const records = [{ ...base, state: "attached" as const }];
  const store = {
    get: async () => undefined,
    put: async () => undefined,
    list: async () => records,
  };
  const { code, text } = await runCapturingStdout(() =>
    serviceCommand(
      serviceContext({ "kore-api-attachment": true }, ["orders"]),
      store,
    ),
  );
  expect(code).toBe(0);
  expect(JSON.parse(text)).toEqual([
    { product: "flags", environment: "local", state: "attached", domain: null },
  ]);
});

test("kore service status says no persistent store is wired and exits 1 with the flag on and an empty store", async () => {
  const { code, text } = await runCapturingStdout(() =>
    serviceCommand(
      serviceContext({ "kore-api-attachment": true }, ["orders"]),
      memoryStore(),
    ),
  );
  expect(code).toBe(1);
  expect(text).toContain("orders");
  expect(text).toContain("no persistent attachment store is wired");
});

test("kore service status refuses a call with no service name and names the usage", async () => {
  const error = await serviceCommand(
    serviceContext({ "kore-api-attachment": true }, []),
    memoryStore(),
  ).catch((caught: unknown) => caught);
  expect(String(error)).toContain("kore service status <name>");
});
