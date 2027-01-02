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
  relayCommand,
  usage as commandsUsage,
} from "./commands.js";
import {
  serviceCommand,
  ticketWorkCloseCommand,
  ticketWorkCommand,
} from "./commands-product.js";
import { usage } from "./usage.js";
import { parseArgs } from "./flags.js";
import type { CommandContext } from "./context.js";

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
    "lanes-proof",
    "delivery-pass",
    "app-images",
    "images",
    "app-secret",
    "service",
    "ticket-result",
    "ticket-work",
    "consent-stop",
    "ticket-work-close",
    "relay",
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
    "lanes-proof": [],
    "delivery-pass": [],
    "app-images": [],
    images: ["lock", "copy-app"],
    "app-secret": [],
    service: [],
    "ticket-result": [],
    "ticket-work": [],
    "consent-stop": [],
    "ticket-work-close": [],
    relay: [],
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
  expect(runOf("ticket-result")).toBe(
    handlerOf(delivery, "ticketResultCommand"),
  );
  expect(runOf("ticket-work")).toBe(ticketWorkCommand);
  expect(runOf("ticket-work-close")).toBe(ticketWorkCloseCommand);
  expect(runOf("relay")).toBe(relayCommand);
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

test("kore relay run refuses a missing goal, an unknown action and a bad limit before any call", async () => {
  const run = vi.fn();
  const context = (action: string, args: string[]) =>
    ({ action, parsed: parseArgs(args), repository: { root: "/repo" }, runner: { run }, json: false }) as unknown as CommandContext;

  await expect(relayCommand(context("run", ["--owner", "junners"]))).rejects.toThrow(/--goal <issue number>/);
  await expect(relayCommand(context("list", ["--goal", "100", "--owner", "junners"]))).rejects.toThrow(/has one action, run/);
  await expect(relayCommand(context("run", ["--goal", "100", "--owner", "junners", "--limit", "0"]))).rejects.toThrow(/--limit/);
  expect(run).not.toHaveBeenCalled();
});
