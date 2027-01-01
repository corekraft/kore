import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

async function parsed<T>(path: string): Promise<T> {
  return parse(await readFile(join(await findRoot(), path), "utf8")) as T;
}

function nonprodFlagFile(): Promise<{ flags: Record<string, boolean> }> {
  return parsed("infra/environments/nonprod/flags/agent-runtime.json");
}

function declaredFlags(): Promise<{
  flags: { name: string; default: boolean }[];
}> {
  return parsed("apps/agent-runtime/flags.yaml");
}

test("every flag that the nonprod flag file of agent-runtime names is declared in its flags.yaml", async () => {
  const declared = (await declaredFlags()).flags.map((flag) => flag.name);
  const { flags } = await nonprodFlagFile();
  expect(
    Object.keys(flags).filter((name) => !declared.includes(name)),
  ).toEqual([]);
});

test("every flag that flags.yaml declares and the nonprod flag file does not name is off by default", async () => {
  const { flags } = await nonprodFlagFile();
  const named = Object.keys(flags);
  const unnamedOn = (await declaredFlags()).flags
    .filter((flag) => !named.includes(flag.name) && flag.default)
    .map((flag) => flag.name);
  expect(unnamedOn).toEqual([]);
});

test("the nonprod flag file of agent-runtime turns sandbox-api, substrate, caller-tokens, ticket-work and ticket-work-repeat on, turns start-waits, credential-filter, unknown-flags-warn and ticket-work-lanes off, and holds nothing else", async () => {
  expect(await nonprodFlagFile()).toEqual({
    flags: {
      "agent-runtime.sandbox-api": true,
      "agent-runtime.substrate": true,
      "agent-runtime.caller-tokens": true,
      "agent-runtime.ticket-work": true,
      "agent-runtime.ticket-work-repeat": true,
      "agent-runtime.ticket-work-lanes": false,
      "agent-runtime.start-waits": false,
      "agent-runtime.credential-filter": false,
      "agent-runtime.unknown-flags-warn": false,
    },
  });
});
