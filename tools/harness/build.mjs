import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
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
const judge = resolve(here, "src/judge");
const ruleSources = Object.fromEntries(
  readdirSync(judge)
    .filter((name) => name.endsWith(".ts") && !/\.(spec|test)\.ts$/.test(name))
    .sort()
    .map((name) => [
      name,
      createHash("sha256")
        .update(readFileSync(resolve(judge, name), "utf8"))
        .digest("hex"),
    ]),
);
const client =
  process.argv[3] !== undefined
    ? resolve(process.argv[3])
    : process.argv[2] === undefined
      ? resolve(here, "../../skills/bin/hook-client.mjs")
      : undefined;
const hostUpdate =
  process.argv[4] !== undefined
    ? resolve(process.argv[4])
    : process.argv[2] === undefined
      ? resolve(here, "../../skills/bin/host-update.mjs")
      : undefined;

const runnerToken =
  process.argv[5] !== undefined
    ? resolve(process.argv[5])
    : process.argv[2] === undefined
      ? resolve(here, "../../skills/bin/runner-token.mjs")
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
      banner: {
        js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
      },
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

const define = {
  __HARNESS_COMMIT__: JSON.stringify(commit),
  __HARNESS_RULE_SOURCES__: JSON.stringify(JSON.stringify(ruleSources)),
};
await bundleTo(resolve(here, "src/main.ts"), outfile, define);
await bundleTo(
  resolve(here, "src/hook/guard-only.ts"),
  resolve(dirname(outfile), "harness-guard.mjs"),
  define,
);
if (client !== undefined) {
  await bundleTo(resolve(here, "src/hook/client-entry.ts"), client, {});
}
if (hostUpdate !== undefined) {
  await bundleTo(resolve(here, "src/host-update/shadow-entry.ts"), hostUpdate, {
    __HOST_UPDATE_COMMIT__: JSON.stringify(commit),
  });
}
if (runnerToken !== undefined) {
  await bundleTo(resolve(here, "src/runner-token/entry.ts"), runnerToken, {});
}
