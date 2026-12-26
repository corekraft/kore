import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { given, run, tag } from "./agent-substrate-golden-job-support.js";

async function main(mode: string, made: Record<string, string> = {}) {
  const { env } = await given(mode);
  const root = await findRoot();
  const preload = join(
    root,
    "tools/kore/integration/config/agent-substrate-golden-main-preload.mjs",
  );
  return spawnSync(
    process.execPath,
    [
      "--import",
      pathToFileURL(preload).href,
      join(
        root,
        "infra/charts/platform-substrate/files/golden-digest/main.mjs",
      ),
      mode,
    ],
    { env: { ...env, MADE_UP_TAG: tag, ...made }, encoding: "utf8" },
  );
}

const recorded = async () =>
  (await run("record")).written[0]!.data["digests.json"]!;

test.each(["record", "verify"])(
  "prints the lines of a %s run and exits 0 only when each object is equal",
  async (mode) => {
    const made = { MADE_UP_RECORD: await recorded() };
    const equal = await main(mode, made);
    expect(equal.stdout).toContain("result equal");
    expect(equal.status, equal.stderr).toBe(0);
    const changed = await main(mode, { ...made, MADE_UP_PAGES: "changed" });
    expect(changed.stdout).toContain("pages.img.zstd different");
    expect(changed.stdout).toContain("result different");
    expect(changed.status, changed.stderr).toBe(1);
  },
);

test("prints an error and exits 2, with no result line, when a call fails", async () => {
  const failed = await main("verify", { MADE_UP_STATUS: "403" });
  expect(failed.stderr).toContain("answered 403 to the GET of the ConfigMap");
  expect(failed.stdout).not.toContain("result");
  expect(failed.status).toBe(2);
});
