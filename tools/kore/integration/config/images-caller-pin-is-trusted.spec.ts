import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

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

async function imagePolicyValues(environment: string): Promise<unknown> {
  return parse(
    await readFile(
      join(
        await findRoot(),
        "infra/environments",
        environment,
        "values/image-policy.yaml",
      ),
      "utf8",
    ),
  );
}

test("the app images commit that images.yml pins is a local app signer, with the older local signer kept", async () => {
  const pinned = await pinnedSubject();
  const values = (await imagePolicyValues("local")) as {
    appSigners: { trust: { subjects: string[] } };
  };

  expect(values.appSigners.trust.subjects).toEqual([
    previousLocalSubject,
    pinned,
  ]);
});

test("the app images commit that images.yml pins is a trusted app subject of nonprod", async () => {
  const pinned = await pinnedSubject();
  const values = (await imagePolicyValues("nonprod")) as {
    trust?: { appSubjects?: string[] };
  };

  expect(values.trust?.appSubjects).toContain(pinned);
});
