import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { localAppSubjects } from "../../src/config/app-signers.js";
import { findRoot, loadRepository } from "../../src/config/index.js";

const previousLocalSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";

async function pinnedSubject(): Promise<string> {
  const workflow = parse(
    await readFile(
      join(await findRoot(), ".github/workflows/images.yml"),
      "utf8",
    ),
  ) as { jobs: { images: { uses: string } } };
  return `https://github.com/${workflow.jobs.images.uses}`;
}

test("the app images commit that images.yml pins is a local app signer, with the older local signer kept", async () => {
  const pinned = await pinnedSubject();
  const local = await loadRepository("local");

  expect(localAppSubjects(local)).toEqual([previousLocalSubject, pinned]);
});

test("the app images commit that images.yml pins is a trusted app subject of nonprod", async () => {
  const pinned = await pinnedSubject();
  const nonprod = await loadRepository("nonprod");
  const trust = nonprod.imageTrustValues?.["trust"] as
    | { appSubjects?: string[] }
    | undefined;

  expect(trust?.appSubjects).toContain(pinned);
});
