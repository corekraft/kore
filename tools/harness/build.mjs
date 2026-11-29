// Builds the harness bundle (ADR 0092). The bundle is written beside its
// destination and renamed into place, so a hook that reads it mid-build sees
// the old complete file or the new one, never a half-written one (the guard
// would fail open on a truncated bundle).
// Usage: node build.mjs [outfile]   (default ../../skills/bin/harness.mjs)
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { renameSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outfile = resolve(
  process.argv[2] ?? resolve(here, "../../skills/bin/harness.mjs"),
);
// The commit the bundle is built at; `harness judge precheck` compares it with origin/main.
const commit = (() => {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: here,
      encoding: "utf8",
    }).trim();
  } catch {
    return "";
  }
})();
// The hook client (#2354) is built beside the bundle: a small entry that talks to the resident
// hook server and runs the bundle only when it cannot.
const client = resolve(dirname(outfile), "hook-client.mjs");

/** Builds one entry to `destination`, through a temporary file renamed into place. */
async function bundleTo(entry, destination, define) {
  const temp = `${destination}.${process.pid}.tmp`;
  try {
    await build({
      entryPoints: [entry],
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node26",
      define,
      legalComments: "none",
      outfile: temp,
      logLevel: "error",
    });
    renameSync(temp, destination);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

await bundleTo(resolve(here, "src/main.ts"), outfile, {
  __HARNESS_COMMIT__: JSON.stringify(commit),
});
await bundleTo(resolve(here, "src/hook/client-entry.ts"), client, {});
