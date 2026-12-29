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
const API_TAG = `ghcr.io/corekraft/kore/api:sha256-${"a".repeat(64)}.sig`;
const WEB_TAG = `ghcr.io/corekraft/kore/web:sha256-${"b".repeat(64)}.sig`;
const READ = "exec -- crane digest";
const STAND_IN_MISE = `#!/usr/bin/env bash
echo "$*" >> "$OUT/calls"
[[ "$*" != "$REFUSED" ]]
`;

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
  writeFileSync(mise, STAND_IN_MISE);
  chmodSync(mise, 0o755);
  const script = join(dir, "step.sh");
  writeFileSync(script, stepScript(workflow, SIGN_STEP));
  const searchPath = `${dir}:${process.env["PATH"] ?? ""}`;
  const result = spawnSync("bash", [script], {
    encoding: "utf8",
    env: cleanGitEnv({
      PATH: searchPath,
      HOME: dir,
      OUT: dir,
      REFUSED: refusedCall,
    }),
  });
  const calls = join(dir, "calls");
  return {
    status: result.status,
    stderr: result.stderr,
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
    `${READ} ${API_TAG}`,
    `${BUNDLE} ${WEB}`,
    `${LEGACY} ${WEB}`,
    `${READ} ${WEB_TAG}`,
  ]);
});

test("a refused read of the signature tag stops the sign step before the next image and says why in one line", async () => {
  const result = await sign(`${READ} ${API_TAG}`);

  expect(result.status).not.toBe(0);
  expect(result.stderr.split("\n").filter(Boolean)).toEqual([
    `${API}: could not read this image's signature in the form that Policy Controller reads (the crane error is above), so nothing more is published. Check the registry and the login, then rerun the workflow.`,
  ]);
  expect(result.calls).toEqual([
    `${BUNDLE} ${API}`,
    `${LEGACY} ${API}`,
    `${READ} ${API_TAG}`,
  ]);
});

test("a refused legacy signature fails the sign step before the next image", async () => {
  const result = await sign(`${LEGACY} ${API}`);

  expect(result.status).not.toBe(0);
  expect(result.calls).toEqual([`${BUNDLE} ${API}`, `${LEGACY} ${API}`]);
});
