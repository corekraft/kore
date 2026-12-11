import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

export const run = promisify(execFile);
export const digest = `sha256:${"0".repeat(64)}`;
export const image = `ghcr.io/corekraft/kore/canary-prober@${digest}`;
export const baseURL = "http://service-page.kore.internal";
export const valid = ["--set", `image=${image}`, "--set", `baseURL=${baseURL}`];

export async function render(...args: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "canary-prober",
    join(root, "infra/charts/canary-prober"),
    ...args,
  ]);
  return stdout;
}

export function documents(rendered: string): string[] {
  return rendered.split(/^---$/m).filter((doc) => /^kind: /m.test(doc));
}

export function onlyDocument(rendered: string, kind: string): string {
  const found = documents(rendered).filter((doc) =>
    new RegExp(`^kind: ${kind}$`, "m").test(doc),
  );
  assert.equal(found.length, 1, `the chart renders exactly one ${kind}`);
  return found[0]!;
}

export function cronJob(rendered: string): string {
  return onlyDocument(rendered, "CronJob");
}

export function deployment(rendered: string): string {
  return onlyDocument(rendered, "Deployment");
}

export function envValue(job: string, name: string): string | undefined {
  return new RegExp(`name: ${name}, value: "([^"]*)"`).exec(job)?.[1];
}
