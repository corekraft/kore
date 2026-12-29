import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const revision = "c".repeat(40);
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
  },
});

async function delivery(...extra: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set",
    `revision=${revision}`,
    "--set",
    "environment=local",
    "--set",
    "flagServiceDelivery=true",
    "--set-json",
    `templateImages=${lockEntries}`,
    ...extra,
  ]);
  return stdout;
}

const heldLanes = ["--set-json", 'heldServices=["lanes"]'];
const recordsOn = ["--set", "serviceRecords=true"];

test("with heldServices on, the ApplicationSet selector leaves the lanes Service out, next to undercurrent while it is off", async () => {
  const rendered = await delivery(...heldLanes);
  expect(rendered).toMatch(/operator: NotIn, values: \[lanes, undercurrent\]/);
});

test("with heldServices and undercurrent-delivery on, the ApplicationSet selector leaves out only lanes", async () => {
  const rendered = await delivery(
    ...heldLanes,
    "--set",
    "undercurrentDelivery=true",
  );
  expect(rendered).toMatch(/operator: NotIn, values: \[lanes\]/);
});

test("with heldServices and serviceRecords on, the records Application holds back lanes.yaml next to undercurrent.yaml", async () => {
  const rendered = await delivery(...heldLanes, ...recordsOn);
  expect(rendered).toContain('      exclude: "{lanes.yaml,undercurrent.yaml}"');
});

test("with heldServices and undercurrent-delivery on, the records Application holds back lanes.yaml alone", async () => {
  const rendered = await delivery(
    ...heldLanes,
    ...recordsOn,
    "--set",
    "undercurrentDelivery=true",
  );
  expect(rendered).toContain('      exclude: "lanes.yaml"');
});

test("without heldServices, the records Application still holds back only undercurrent.yaml, so the render is unchanged", async () => {
  const rendered = await delivery(...recordsOn);
  expect(rendered).toContain('      exclude: "undercurrent.yaml"');
  expect(rendered).not.toContain("lanes");
});

test("with heldServices and suborgTenancy on, the records Application holds back lanes.json next to the release files and undercurrent.json", async () => {
  const rendered = await delivery(
    ...heldLanes,
    ...recordsOn,
    "--set",
    "suborgTenancy=true",
  );
  expect(rendered).toContain(
    '      exclude: "{*.release.json,lanes.json,undercurrent.json}"',
  );
});

test("with heldServices, suborgTenancy and undercurrent-delivery on, the records Application holds back lanes.json next to the release files", async () => {
  const rendered = await delivery(
    ...heldLanes,
    ...recordsOn,
    "--set",
    "suborgTenancy=true",
    "--set",
    "undercurrentDelivery=true",
  );
  expect(rendered).toContain('      exclude: "{*.release.json,lanes.json}"');
});

test.each([
  ["the default render", []],
  ["the render with serviceRecords on", recordsOn],
])(
  "the flag-off hold changes only an exclusion line of %s, so the render differs from main by the lanes name alone",
  async (_title, extra) => {
    const held = (await delivery(...heldLanes, ...extra)).split("\n");
    const plain = (await delivery(...extra)).split("\n");
    expect(held).toHaveLength(plain.length);
    const differing = held.filter((line, i) => line !== plain[i]);
    expect(differing.length).toBeGreaterThan(0);
    for (const line of differing) {
      expect(line).toMatch(/NotIn|exclude:/);
      expect(line).toContain("lanes");
    }
  },
);

test("with suborgTenancy on and nothing held, the records Application keeps its release and undercurrent excludes, so the render is unchanged", async () => {
  const rendered = await delivery(...recordsOn, "--set", "suborgTenancy=true");
  expect(rendered).toContain(
    '      exclude: "{*.release.json,undercurrent.json}"',
  );
});
