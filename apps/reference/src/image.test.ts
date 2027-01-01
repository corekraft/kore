import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const expectedFromLine =
  "FROM node:26.15.1-alpine3.24@sha256:dd6f241b9c59c6b93629e3b597f4581a834bce342b9834a68cd6cb264abe113f";

test("the reference image is built from the Node 26.15.1 base image pinned by digest", async () => {
  const dockerfile = await readFile(new URL("../Dockerfile", import.meta.url), "utf8");
  const fromLines = dockerfile.match(/^FROM .+$/gm) ?? [];
  assert.deepEqual(
    fromLines,
    [expectedFromLine],
    `apps/reference/Dockerfile must have exactly one FROM line, \`${expectedFromLine}\`. ` +
      "Change the base image in the Dockerfile and this test's expected line together.",
  );
});
