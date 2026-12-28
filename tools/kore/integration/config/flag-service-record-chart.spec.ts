import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

async function renderBffOnly(): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    "--set",
    "service=flag-service",
    "--set",
    `bff.image=${bff}`,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const ofKind = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));
const named = (docs: string[], kind: string, name: string) =>
  ofKind(docs, kind).find((doc) => doc.includes(`\n  name: ${name}\n`));

test("a BFF with no frontend renders the BFF Deployment and no frontend Deployment", async () => {
  const docs = await renderBffOnly();
  expect(named(docs, "Deployment", "flag-service-bff")).toBeDefined();
  expect(ofKind(docs, "Deployment")).toHaveLength(1);
  expect(named(docs, "Deployment", "flag-service-frontend")).toBeUndefined();
});
