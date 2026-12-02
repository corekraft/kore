import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { renameSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outfile = resolve(
  process.argv[2] ?? resolve(here, "../../skills/bin/harness.mjs"),
);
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
const client =
  process.argv[3] !== undefined
    ? resolve(process.argv[3])
    : process.argv[2] === undefined
      ? resolve(here, "../../skills/bin/hook-client.mjs")
      : undefined;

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
if (client !== undefined) {
  await bundleTo(resolve(here, "src/hook/client-entry.ts"), client, {});
}
