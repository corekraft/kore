import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { findRoot } from "../../src/config/index.js";
import { digest, documents } from "./canary-prober-chart-support.js";

export const publisherImage = `ghcr.io/corekraft/kore/kore-uptime-publisher@${digest}`;
export const ingestUrl =
  "https://undercurrent.canary.nonprod.corekraft.ca/api/cockpit/snapshots";
export const publisherOn = [
  "--set",
  "uptimePublisher.enabled=true",
  "--set",
  `uptimePublisher.image=${publisherImage}`,
  "--set",
  `uptimePublisher.ingestUrl=${ingestUrl}`,
  "--set",
  "uptimePublisher.environment=nonprod",
];

export function uptimeJob(rendered: string): string {
  const found = documents(rendered).filter(
    (doc) =>
      /^kind: CronJob$/m.test(doc) && /^  name: uptime-publisher$/m.test(doc),
  );
  assert.equal(
    found.length,
    1,
    "the chart renders one uptime-publisher CronJob",
  );
  return found[0]!;
}

export function kinds(rendered: string): (string | undefined)[] {
  return documents(rendered).map((doc) => /^kind: (\S+)$/m.exec(doc)?.[1]);
}

export async function dockerfile(): Promise<string> {
  return readFile(
    join(await findRoot(), "images/uptime-publisher/Dockerfile"),
    "utf8",
  );
}

export function entrypointOf(text: string): string[] {
  const match = /^ENTRYPOINT (\[.*\])$/m.exec(text);
  assert.ok(match, "the uptime publisher Dockerfile sets an ENTRYPOINT array");
  return JSON.parse(match[1]!) as string[];
}

export function userIdOf(text: string): number {
  const final = text.slice(text.lastIndexOf("\nFROM ") + 1);
  const match = /^USER (\d+):\d+$/m.exec(final);
  assert.ok(match, "the uptime publisher's final stage sets a numeric USER");
  return Number(match[1]);
}
