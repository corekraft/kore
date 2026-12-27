import { expect, test, vi } from "vitest";
import * as infra from "./commands-infra.js";
import * as local from "./commands-local.js";
import * as dns from "./commands-dns.js";
import * as delivery from "./commands-delivery.js";
import * as read from "./commands-read.js";
import * as ops from "./commands-ops.js";
import * as policy from "./commands-policy.js";
import {
  COMMANDS,
  isMutating,
  serviceCommand,
  usage as commandsUsage,
} from "./commands.js";
import { memoryStore, type AttachmentRecord } from "../kore-api/index.js";
import type { CommandContext } from "./context.js";
import { usage } from "./usage.js";

function handlerOf(module: object, name: string): unknown {
  return (module as Record<string, unknown>)[name];
}

vi.mock("./commands-infra.js");
vi.mock("./commands-ops.js");
vi.mock("./commands-policy.js");
vi.mock("./commands-local.js");
vi.mock("./commands-dns.js");
vi.mock("./commands-delivery.js");
vi.mock("./commands-read.js");

test("the command table names every command, in dispatch order", () => {
  expect([...COMMANDS.keys()]).toEqual([
    "doctor",
    "validate",
    "status",
    "journal",
    "ops",
    "policy",
    "cluster",
    "platform",
    "data",
    "backup",
    "app",
    "local",
    "signer",
    "registry",
    "secrets",
    "trust",
    "dns",
    "eval",
    "app-check",
    "n1",
    "delivery-pass",
    "app-images",
    "images",
    "app-secret",
    "service",
  ]);
});

test("each command's mutating actions are exactly the actions that change its environment", () => {
  expect(
    Object.fromEntries(
      [...COMMANDS].map(([name, spec]) => [name, spec.mutations]),
    ),
  ).toEqual({
    doctor: [],
    validate: [],
    status: [],
    journal: [],
    ops: [],
    policy: [],
    cluster: ["up", "stop", "destroy"],
    platform: ["bootstrap", "up", "gate-check", "stop", "destroy", "uninstall"],
    data: ["export", "restore", "backup", "clone", "openbao-restore"],
    backup: ["prune", "ledger-copy", "write-credential"],
    app: ["up", "down"],
    local: ["up", "down"],
    signer: ["swap-key"],
    registry: ["rotate-credentials"],
    secrets: ["sync", "smtp", "tokens", "backup", "certificate"],
    trust: ["install"],
    dns: ["install", "uninstall"],
    eval: [],
    "app-check": [],
    n1: [],
    "delivery-pass": [],
    "app-images": [],
    images: ["lock", "copy-app"],
    "app-secret": [],
    service: [],
  });
});

function runOf(name: string): unknown {
  return (COMMANDS.get(name) as unknown as Record<string, unknown> | undefined)
    ?.run;
}

test("each command runs its own handler", () => {
  expect(runOf("doctor")).toBe(handlerOf(read, "doctorCommand"));
  expect(runOf("validate")).toBe(handlerOf(read, "validateCommand"));
  expect(runOf("status")).toBe(handlerOf(infra, "statusCommand"));
  expect(runOf("journal")).toBe(handlerOf(read, "journalCommand"));
  expect(runOf("ops")).toBe(handlerOf(ops, "opsCommand"));
  expect(runOf("policy")).toBe(handlerOf(policy, "policyCommand"));
  expect(runOf("cluster")).toBe(handlerOf(infra, "clusterCommand"));
  expect(runOf("platform")).toBe(handlerOf(infra, "platformCommand"));
  expect(runOf("data")).toBe(handlerOf(infra, "dataCommand"));
  expect(runOf("backup")).toBe(handlerOf(infra, "backupCommand"));
  expect(runOf("app")).toBe(handlerOf(infra, "appCommand"));
  expect(runOf("local")).toBe(handlerOf(local, "localCommand"));
  expect(runOf("signer")).toBe(handlerOf(local, "signerCommand"));
  expect(runOf("registry")).toBe(handlerOf(local, "registryCommand"));
  expect(runOf("secrets")).toBe(handlerOf(local, "secretsCommand"));
  expect(runOf("trust")).toBe(handlerOf(local, "trustCommand"));
  expect(runOf("dns")).toBe(handlerOf(dns, "dnsCommand"));
  expect(runOf("eval")).toBe(handlerOf(delivery, "evalCommand"));
  expect(runOf("app-check")).toBe(handlerOf(delivery, "appCheckCommand"));
  expect(runOf("n1")).toBe(handlerOf(delivery, "n1Command"));
  expect(runOf("delivery-pass")).toBe(
    handlerOf(delivery, "deliveryPassCommand"),
  );
  expect(runOf("app-images")).toBe(handlerOf(delivery, "appImagesCommand"));
  expect(runOf("images")).toBe(handlerOf(delivery, "imagesCommand"));
  expect(runOf("app-secret")).toBe(handlerOf(local, "appSecretCommand"));
  expect(runOf("service")).toBe(serviceCommand);
});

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

test("a read-only command never mutates, whatever action it is given", () => {
  for (const name of [
    "doctor",
    "validate",
    "journal",
    "ops",
    "policy",
    "eval",
  ]) {
    expect(isMutating(COMMANDS.get(name)!, "anything")).toBe(false);
  }
  expect(isMutating(COMMANDS.get("ops")!, "inventory")).toBe(false);
});

test("a listed action of a command mutates, and an unlisted action of the same command does not", () => {
  const cluster = COMMANDS.get("cluster")!;
  expect(isMutating(cluster, "up")).toBe(true);
  expect(isMutating(cluster, "status")).toBe(false);
  expect(isMutating(cluster, undefined)).toBe(false);
});

test("secrets and trust mutate on every invocation, since no action of theirs is read-only", () => {
  expect(isMutating(COMMANDS.get("secrets")!, "anything")).toBe(true);
  expect(isMutating(COMMANDS.get("trust")!, undefined)).toBe(true);
});

test("the command table re-exports the usage text the CLI prints", () => {
  expect(commandsUsage).toBe(usage);
});
