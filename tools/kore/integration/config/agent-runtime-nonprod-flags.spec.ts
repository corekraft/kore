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

test("the nonprod flag file of agent-runtime names only flags that its flags.yaml declares", async () => {
  const declared = await parsed<{ flags: { name: string }[] }>(
    "apps/agent-runtime/flags.yaml",
  );
  const declaredNames = declared.flags.map((flag) => flag.name);
  const { flags } = await nonprodFlagFile();
  expect(
    Object.keys(flags).filter((name) => !declaredNames.includes(name)),
  ).toEqual([]);
});

test("the nonprod flag file of agent-runtime turns sandbox-api, substrate, caller-tokens and ticket-work on, keeps the other flags off, and holds nothing else", async () => {
  expect(await nonprodFlagFile()).toEqual({
    flags: {
      "agent-runtime.sandbox-api": true,
      "agent-runtime.substrate": true,
      "agent-runtime.caller-tokens": true,
      "agent-runtime.start-waits": false,
      "agent-runtime.resume-waits": false,
      "agent-runtime.credential-filter": false,
      "agent-runtime.ticket-work": true,
      "agent-runtime.ticket-work-paths": false,
      "agent-runtime.ticket-work-repeat": false,
      "agent-runtime.key-set-time-limit": false,
    },
  });
});
