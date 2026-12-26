import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function read(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function nodeVersionJob(): Promise<string> {
  return jobBlock("base-image-node-version");
}

async function jobBlock(name: string): Promise<string> {
  const lines = (await read(".github/workflows/check.yml")).split("\n");
  const start = lines.indexOf(`  ${name}:`);
  assert.ok(start >= 0, `check.yml has a ${name} job`);
  const next = lines.findIndex(
    (line, index) => index > start && /^ {2}[a-z][\w-]*:$/.test(line),
  );
  return lines.slice(start, next < 0 ? lines.length : next).join("\n");
}

test("the job logs the Node version of the distroless runtime image", async () => {
  const job = await nodeVersionJob();
  assert.match(job, /^ {4}runs-on: ubuntu-latest$/m);
  assert.match(job, /^ {4}permissions:\n {6}contents: read$/m);
  assert.match(job, /docker pull "\$image"/);
  assert.match(job, /echo "Node version of \$image: \$version"/);
});

test("the job starts the distroless runtime image that the Backstage image pins, with no network and the non-root user", async () => {
  const job = await nodeVersionJob();
  const versions = await read("infra/catalog/versions.yaml");
  const pinned = /"backstage-runtime": "([^"]+)"/.exec(versions)?.[1] ?? "";
  assert.ok(pinned.length > 0, "versions.yaml records backstage-runtime");
  assert.ok(job.includes(`image=${pinned}`), "the job names the same digest");
  assert.match(
    job,
    /docker run --rm --network none --user 65532:65532 --entrypoint \/nodejs\/bin\/node "\$image" -v/,
  );
});

test("the changes job turns the Node version job on for an image Dockerfile, the version catalog or the check workflow, and on every event but a pull request", async () => {
  const changes = await jobBlock("changes");
  assert.match(
    changes,
    /^ {6}base_image_node_version: \$\{\{ steps\.filter\.outputs\.base_image_node_version \}\}$/m,
  );
  const workflow = await read(".github/workflows/check.yml");
  assert.ok(
    workflow.includes(
      String.raw`grep -qE '^(images/([^/]+/)*Dockerfile|infra/catalog/versions\.yaml|\.github/workflows/check\.yml)$' <<<"$changed"`,
    ),
  );
  assert.ok(workflow.includes('echo "base_image_node_version=true"'));
});

test("the Node version job needs the changes job and runs only when its output is true", async () => {
  const job = await nodeVersionJob();
  assert.match(job, /^ {4}needs: changes$/m);
  assert.match(
    job,
    /^ {4}if: needs\.changes\.outputs\.base_image_node_version == 'true'$/m,
  );
});

test("the aggregate check job waits for the Node version job, so a failed version check fails check", async () => {
  const check = await jobBlock("check");
  assert.match(check, /^ {6}- base-image-node-version$/m);
});

test("the job fails when the started runtime is not a Node 26 release, and names the Dockerfile pins to check", async () => {
  const job = await nodeVersionJob();
  assert.match(job, /case "\$version" in\n\s+v26\.\*\) ;;/);
  assert.match(
    job,
    /expected a Node 26 runtime from the distroless base, got '\$version'; check the FROM lines in images\/backstage\/Dockerfile/,
  );
});
