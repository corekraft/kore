import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { parseFlagState } from "../../src/delivery/flag-state.js";
import type { FlagsManifest } from "../../src/delivery/flags-manifest.js";

async function nonprod(): Promise<{
  declared: string[];
  states: Record<string, boolean> | undefined;
  failures: string[];
}> {
  const root = await findRoot();
  const manifest = parse(
    await readFile(join(root, "apps/agent-runtime/flags.yaml"), "utf8"),
  ) as FlagsManifest;
  const { state, failures } = parseFlagState(
    await readFile(
      join(root, "infra/environments/nonprod/flags/agent-runtime.json"),
      "utf8",
    ),
    manifest,
  );
  return {
    declared: manifest.flags.map((flag) => flag.name),
    states: state?.flags,
    failures,
  };
}

test("the nonprod flag file of agent-runtime names exactly the flags that its flags.yaml declares", async () => {
  const { declared, states, failures } = await nonprod();
  expect(failures).toEqual([]);
  expect(Object.keys(states ?? {}).sort()).toEqual([...declared].sort());
});

test("each flag of agent-runtime is off in the nonprod flag file", async () => {
  const { states } = await nonprod();
  expect(states).toEqual({
    "agent-runtime.sandbox-api": false,
    "agent-runtime.substrate": false,
  });
});
