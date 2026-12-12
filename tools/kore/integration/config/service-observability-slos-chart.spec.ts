import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

async function render(...set: string[]): Promise<string> {
  const { stdout } = await run("helm", [
    "template",
    "service-observability",
    join(await findRoot(), "infra/charts/service-observability"),
    ...set,
  ]);
  return stdout;
}

const slos = {
  leads: {
    objective: 99.9,
    errorQuery: 'sum(rate(errors{namespace="leads--local"}[5m]))',
    totalQuery: 'sum(rate(total{namespace="leads--local"}[5m]))',
  },
};

test("the observability chart accepts the slos value, a map of each Service's SLO", async () => {
  await expect(
    render("--set-json", `slos=${JSON.stringify(slos)}`),
  ).resolves.toEqual(expect.any(String));
});

test("the SLO values change no rendered object while no template reads them, so a Service with no SLO renders as before", async () => {
  expect(await render("--set-json", `slos=${JSON.stringify(slos)}`)).toBe(
    await render(),
  );
});
