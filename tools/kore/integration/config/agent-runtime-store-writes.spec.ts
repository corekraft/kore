import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { findRoot, loadRepository } from "../../src/config/index.js";

interface Values {
  store?: { substrateWrites?: boolean };
  flags?: Record<string, boolean>;
}

interface Source {
  path: string;
  values: Values;
}

const flag = "agent-runtime.sandbox-api";

function openStoreRefusal(
  store: readonly Source[],
  service: readonly Source[],
): string | undefined {
  const writes = store.findLast(
    ({ values }) => values.store?.substrateWrites !== undefined,
  );
  const api = service.findLast(({ values }) => values.flags?.[flag] !== undefined);
  if (
    writes?.values.store?.substrateWrites !== true ||
    api?.values.flags?.[flag] !== true
  ) {
    return undefined;
  }
  return (
    `kore-nonprod has the store writes open and ${flag} on, so a sandbox can start and be written to the store. ` +
    `Set store.substrateWrites to false in ${writes.path}, or set ${flag} to false in ${api.path}.`
  );
}

async function applied(...paths: string[]): Promise<Source[]> {
  const root = await findRoot();
  return Promise.all(
    paths.map(async (path) => ({
      path,
      values: (parse(await readFile(join(root, path), "utf8")) ?? {}) as Values,
    })),
  );
}

const chart = "infra/charts/platform-substrate/values.yaml";

test("kore-nonprod never has the store writes open while the sandbox API is on", async () => {
  const { environment } = await loadRepository("nonprod", await findRoot());
  const files = (component: string) =>
    environment.componentValues?.[component] ?? [];

  expect(
    openStoreRefusal(
      await applied(chart, ...files("kore-agent-substrate")),
      await applied(...files("kore-agent-runtime")),
    ),
  ).toBeUndefined();
});

function source(path: string, values: Values): Source {
  return { path, values };
}

const flags = (on: boolean) => source("flags.json", { flags: { [flag]: on } });
const writes = (path: string, open: boolean) =>
  source(path, { store: { substrateWrites: open } });

test("open store writes with the sandbox API on are refused, and the refusal names both files to change", () => {
  expect(
    openStoreRefusal(
      [writes("chart.yaml", false), writes("nonprod.yaml", true)],
      [flags(true)],
    ),
  ).toBe(
    "kore-nonprod has the store writes open and agent-runtime.sandbox-api on, so a sandbox can start and be written " +
      "to the store. Set store.substrateWrites to false in nonprod.yaml, or set agent-runtime.sandbox-api to false " +
      "in flags.json.",
  );
});

test.each([
  ["the writes are closed", [writes("chart.yaml", false)], [flags(true)]],
  ["the sandbox API is off", [writes("chart.yaml", true)], [flags(false)]],
  [
    "a later file closes the writes",
    [writes("chart.yaml", true), writes("nonprod.yaml", false)],
    [flags(true)],
  ],
  ["no file names the flag", [writes("chart.yaml", true)], []],
])("nothing is refused when %s", (_case, store, service) => {
  expect(openStoreRefusal(store, service)).toBeUndefined();
});
