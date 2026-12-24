import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { cleanGitEnv, stepScript } from "./app-images-proof-support.js";

const SIGN_STEP = "Sign each image digest, keylessly";
const BUNDLE = "exec -- cosign sign --yes";
const LEGACY = `${BUNDLE} --new-bundle-format=false --use-signing-config=false`;
const API = `ghcr.io/corekraft/kore/api@sha256:${"a".repeat(64)}`;
const WEB = `ghcr.io/corekraft/kore/web@sha256:${"b".repeat(64)}`;

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-images-sign-"));
  const candidates = [API, WEB].map((image) => {
    const [ref, digest] = image.split("@");
    return JSON.stringify({ ref, digest });
  });
  writeFileSync(join(dir, "candidates.ndjson"), `${candidates.join("\n")}\n`);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function sign(refusedCall = "none") {
  const workflow = readFileSync(
    join(await findRoot(), ".github/workflows/app-images.yml"),
    "utf8",
  );
  const mise = join(dir, "mise");
  writeFileSync(
    mise,
    `#!/usr/bin/env bash\necho "$*" >> "$OUT/calls"\n[[ "$*" != "${refusedCall}" ]]\n`,
  );
  chmodSync(mise, 0o755);
  const script = join(dir, "step.sh");
  writeFileSync(script, stepScript(workflow, SIGN_STEP));
  const result = spawnSync("bash", [script], {
    encoding: "utf8",
    env: cleanGitEnv({
      PATH: `${dir}:${process.env["PATH"] ?? ""}`,
      HOME: dir,
      OUT: dir,
    }),
  });
  const calls = join(dir, "calls");
  return {
    status: result.status,
    calls: existsSync(calls)
      ? readFileSync(calls, "utf8").split("\n").filter(Boolean)
      : [],
  };
}

test("signs each image digest in the bundle form and then in the legacy form", async () => {
  const result = await sign();

  expect(result.status).toBe(0);
  expect(result.calls).toEqual([
    `${BUNDLE} ${API}`,
    `${LEGACY} ${API}`,
    `${BUNDLE} ${WEB}`,
    `${LEGACY} ${WEB}`,
  ]);
});

test("a refused legacy signature fails the sign step before the next image", async () => {
  const result = await sign(`${LEGACY} ${API}`);

  expect(result.status).not.toBe(0);
  expect(result.calls).toEqual([`${BUNDLE} ${API}`, `${LEGACY} ${API}`]);
});
