import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  ctx,
  outside,
  useNightlySandbox,
} from "../../src/testing/index.js";
import {
  refuseSetup,
  runWithScratchSnapshot,
  scratch,
} from "./nightly-scratch-support.js";

useNightlySandbox();

const realRoot = fileURLToPath(new URL("../../../../", import.meta.url));

function rootWithScratchOverlay(): void {
  for (const dir of ["infra", "apps", "docs/decisions"]) {
    cpSync(join(realRoot, dir), join(ctx.repo, dir), {
      recursive: true,
      force: false,
      errorOnExist: false,
    });
  }
  cpSync(
    outside("scratch-overlay"),
    join(ctx.repo, "infra/environments/nightly"),
    { recursive: true },
  );
}

async function configCheck(): Promise<void> {
  const previous = process.env.KORE_ROOT;
  process.env.KORE_ROOT = ctx.repo;
  try {
    await loadRepository("nightly", ctx.repo);
  } finally {
    if (previous === undefined) {
      delete process.env.KORE_ROOT;
    } else {
      process.env.KORE_ROOT = previous;
    }
  }
}

test("the scratch overlay passes the config check of kore", async () => {
  expect(runWithScratchSnapshot().status).toBe(0);
  rootWithScratchOverlay();
  await configCheck();
});

test("the scratch overlay's image policy holds no appSigners, and the local overlay keeps it", () => {
  expect(runWithScratchSnapshot().status).toBe(0);
  expect(JSON.parse(scratch("values/image-policy.yaml"))).not.toHaveProperty(
    "appSigners",
  );
  expect(
    JSON.parse(
      readFileSync(
        join(ctx.repo, "infra/environments/local/values/image-policy.yaml"),
        "utf8",
      ),
    ),
  ).toHaveProperty("appSigners");
});

test("the config check still refuses appSigners in an overlay that is not local", async () => {
  expect(runWithScratchSnapshot().status).toBe(0);
  rootWithScratchOverlay();
  writeFileSync(
    join(ctx.repo, "infra/environments/nightly/values/image-policy.yaml"),
    readFileSync(
      join(ctx.repo, "infra/environments/local/values/image-policy.yaml"),
      "utf8",
    ),
  );
  await expect(configCheck()).rejects.toThrow(
    "appSigners: only the local environment reads it, so it is refused in nightly",
  );
});

test("a local image policy with no appSigners fails the night before any local up, naming the file, and cleanup still runs", () => {
  refuseSetup(
    "values/image-policy.yaml",
    '"appSigners":',
    '"appSignersRenamed":',
    /image-policy\.yaml/,
  );
});
