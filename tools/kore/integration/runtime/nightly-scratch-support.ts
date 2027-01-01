import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import { ctx, fakes, outside, run } from "../../src/testing/index.js";

export const scratch = (path: string) =>
  readFileSync(outside(join("scratch-overlay", path)), "utf8");

export function runWithScratchSnapshot() {
  fakes();
  const snapshot = join(ctx.dir, "snapshot-scratch-overlay.sh");
  writeFileSync(
    snapshot,
    `case "$*" in "kore local up"*) rm -rf "${outside("scratch-overlay")}"; cp -R "${ctx.repo}/infra/environments/nightly" "${outside("scratch-overlay")}" ;; esac
exec "${join(ctx.dir, "fake.sh")}" "$@"
`,
  );
  const kore = `bash ${snapshot} kore`;
  return run(["test:live:a"], [], { KORE_NIGHTLY_KORE: kore });
}

export function refuseSetup(
  file: string,
  from: string,
  to: string,
  pattern: RegExp,
) {
  const path = join(ctx.repo, "infra/environments/local", file);
  writeFileSync(path, readFileSync(path, "utf8").replace(from, to));
  const { status, stderr, calls } = runWithScratchSnapshot();
  expect(status).toBe(1);
  expect(stderr).toMatch(pattern);
  expect(calls.some((call) => call.startsWith("kore local up"))).toBe(false);
  expect(calls.at(-1)).toBe(
    "kore local down --environment nightly --prune --purge-data",
  );
}
