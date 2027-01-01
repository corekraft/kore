import { execFileSync, spawnSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const imageFlagsPath =
  "tools/kore/integration/config/agent-runtime-image-flags.json";
const specPath =
  "tools/kore/integration/config/agent-runtime-pinned-flags.spec.ts";
const approvedImagesPath = "infra/catalog/approved-images.yaml";
const flagsAtCommitPath = "apps/agent-runtime/flags.yaml";
const pinImagePattern =
  /(agent-runtime\/service|agent-runtime-service)@sha256:/;

const namedExceptions = [
  {
    digest:
      "sha256:0e539ed037fe6a4cedaa5d70506a0d3e1a2b8092336a4d9fbfaa115dd45d8816",
    reason:
      "kore-local pin, not in the approved list; commit read from the tags with crane digest",
  },
] as const;

type ImageFlagsEntry = {
  digest: string;
  commit: string;
  source: string;
  flagNames: string[];
};

type Pin = { file: string; digest: string };

type NamedException = { digest: string; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function entryLabel(entry: unknown, index: number): string {
  if (
    isRecord(entry) &&
    typeof entry["digest"] === "string" &&
    entry["digest"].length > 0
  ) {
    return entry["digest"];
  }
  return `index ${index}`;
}

function invalidEntry(entry: unknown, index: number, reason: string): never {
  throw new Error(
    `${imageFlagsPath}: entry ${entryLabel(entry, index)} is not valid: ${reason}. To fix: give the entry digest, commit, source and flagNames in the form this spec checks.`,
  );
}

function validateEntry(entry: unknown, index: number): ImageFlagsEntry {
  if (!isRecord(entry)) {
    invalidEntry(entry, index, "it is not an object");
  }
  const digest = entry["digest"];
  if (typeof digest !== "string" || !/^sha256:[0-9a-f]{64}$/.test(digest)) {
    invalidEntry(
      entry,
      index,
      "digest must be sha256: then 64 lowercase hex characters",
    );
  }
  const commit = entry["commit"];
  if (typeof commit !== "string" || !/^[0-9a-f]{40}$/.test(commit)) {
    invalidEntry(entry, index, "commit must be 40 lowercase hex characters");
  }
  const source = entry["source"];
  if (typeof source !== "string" || !/\S/.test(source)) {
    invalidEntry(
      entry,
      index,
      "source must be a string with a non-space character",
    );
  }
  const flagNames = entry["flagNames"];
  if (!Array.isArray(flagNames) || flagNames.length === 0) {
    invalidEntry(
      entry,
      index,
      "flagNames must be a non-empty array of non-empty strings",
    );
  }
  const names: string[] = [];
  for (const name of flagNames) {
    if (typeof name !== "string" || name.length === 0) {
      invalidEntry(
        entry,
        index,
        "flagNames must be a non-empty array of non-empty strings",
      );
    }
    names.push(name);
  }
  return { digest, commit, source, flagNames: names };
}

function parseImageFlags(text: string): ImageFlagsEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `${imageFlagsPath} is not valid JSON: ${error instanceof Error ? error.message : String(error)}. To fix: correct the file, then rerun this spec.`,
    );
  }
  if (!isRecord(parsed) || !Array.isArray(parsed["images"])) {
    throw new Error(
      `${imageFlagsPath} must hold an object with an images array. To fix: correct the file, then rerun this spec.`,
    );
  }
  return parsed["images"].map((entry, index) => validateEntry(entry, index));
}

async function readImageFlags(root: string): Promise<ImageFlagsEntry[]> {
  const text = await readFile(join(root, imageFlagsPath), "utf8");
  return parseImageFlags(text);
}

function checkPinHasEntry(
  pin: Pin,
  entries: ReadonlyMap<string, ImageFlagsEntry>,
): ImageFlagsEntry {
  const entry = entries.get(pin.digest);
  if (entry === undefined) {
    throw new Error(
      `${pin.file} pins ${pin.digest}, which has no entry in ${imageFlagsPath}. To fix: add an entry for ${pin.digest} to ${imageFlagsPath} with digest, commit, source and flagNames.`,
    );
  }
  return entry;
}

function checkFlagDeclared(
  flagFile: string,
  flagName: string,
  digest: string,
  declaredFlagNames: readonly string[],
): void {
  if (!declaredFlagNames.includes(flagName)) {
    throw new Error(
      `${flagFile} names the flag ${flagName}, which the pinned image ${digest} does not declare. To fix: take ${flagName} out of ${flagFile}, or pin an image that declares it.`,
    );
  }
}

function checkDigestAllowed(
  valuesFile: string,
  digest: string,
  approved: ReadonlyMap<string, string>,
  exceptions: readonly NamedException[],
): void {
  if (
    !approved.has(digest) &&
    !exceptions.some((exception) => exception.digest === digest)
  ) {
    throw new Error(
      `${valuesFile} pins ${digest}, which is not in ${approvedImagesPath} and is not a named exception. To fix: approve the image in ${approvedImagesPath}, or add the digest and its reason to the named exceptions in ${specPath}.`,
    );
  }
}

async function environmentFiles(root: string): Promise<string[]> {
  const environmentsDir = join(root, "infra/environments");
  return (
    await readdir(environmentsDir, { recursive: true, withFileTypes: true })
  )
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(environmentsDir, join(entry.parentPath, entry.name))
        .split(sep)
        .join("/"),
    );
}

function visitImages(value: unknown, visit: (image: string) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      visitImages(item, visit);
    }
    return;
  }
  if (!isRecord(value)) {
    return;
  }
  const image = value["image"];
  if (typeof image === "string") {
    visit(image);
  }
  for (const child of Object.values(value)) {
    visitImages(child, visit);
  }
}

async function findPins(root: string): Promise<Pin[]> {
  const files = (await environmentFiles(root))
    .filter((file) => /^[^/]+\/values\/.+/.test(file))
    .sort();
  const pins: Pin[] = [];
  for (const relativeFile of files) {
    const file = `infra/environments/${relativeFile}`;
    const text = await readFile(join(root, file), "utf8");
    let parsed: unknown;
    try {
      parsed = parse(text);
    } catch (error) {
      throw new Error(
        `${file} is not valid YAML: ${error instanceof Error ? error.message : String(error)}. To fix: correct the file, then rerun this spec.`,
      );
    }
    visitImages(parsed, (image) => {
      if (!pinImagePattern.test(image)) {
        return;
      }
      const at = image.lastIndexOf("@");
      if (at === -1) {
        return;
      }
      pins.push({ file, digest: image.slice(at + 1) });
    });
  }
  return pins;
}

async function findFlagFiles(root: string): Promise<string[]> {
  return (await environmentFiles(root))
    .map((file) => `infra/environments/${file}`)
    .filter((file) =>
      /^infra\/environments\/[^/]+\/flags\/agent-runtime\.json$/.test(file),
    )
    .sort();
}

function flagNamesOf(flagFile: string, text: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `${flagFile} is not valid JSON: ${error instanceof Error ? error.message : String(error)}. To fix: correct the file, then rerun this spec.`,
    );
  }
  if (!isRecord(parsed) || !isRecord(parsed["flags"])) {
    throw new Error(
      `${flagFile} must hold an object with a flags object. To fix: correct the file, then rerun this spec.`,
    );
  }
  return Object.keys(parsed["flags"]);
}

async function approvedAgentRuntimeImages(
  root: string,
): Promise<Map<string, string>> {
  const text = await readFile(join(root, approvedImagesPath), "utf8");
  const parsed: unknown = parse(text);
  if (!isRecord(parsed) || !Array.isArray(parsed["images"])) {
    throw new Error(
      `${approvedImagesPath} must hold an object with an images array. To fix: correct the file, then rerun this spec.`,
    );
  }
  const approved = new Map<string, string>();
  for (const imageEntry of parsed["images"]) {
    if (
      !isRecord(imageEntry) ||
      imageEntry["name"] !== "agent-runtime-service"
    ) {
      continue;
    }
    const images: unknown[] = [imageEntry["image"]];
    const next = imageEntry["next"];
    if (isRecord(next)) {
      images.push(next["image"]);
    }
    for (const image of images) {
      if (typeof image !== "string") {
        continue;
      }
      const at = image.lastIndexOf("@");
      if (at === -1) {
        continue;
      }
      approved.set(image.slice(at + 1), image);
    }
  }
  return approved;
}

function gitIn(root: string, args: string[]): string {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=spec",
      "-c",
      "user.email=spec@example.invalid",
      "-c",
      "commit.gpgSign=false",
      ...args,
    ],
    { cwd: root, encoding: "utf8", env: cleanGitEnv() },
  ).trim();
}

function cleanGitEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && !name.startsWith("GIT_")) {
      env[name] = value;
    }
  }
  return env;
}

function hasCommit(root: string, commit: string): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", commit], {
      cwd: root,
      stdio: "ignore",
      env: cleanGitEnv(),
    });
    return true;
  } catch {
    return false;
  }
}

function isShallowRepository(root: string): boolean {
  return gitIn(root, ["rev-parse", "--is-shallow-repository"]) === "true";
}

function fetchCommitHistory(root: string, commit: string): void {
  const shallow = isShallowRepository(root);
  if (!shallow && hasCommit(root, commit)) {
    return;
  }
  const fetchArgs = [
    "fetch",
    ...(shallow ? ["--unshallow"] : []),
    "--no-tags",
    "--filter=blob:none",
    "origin",
    commit,
  ];
  const fetched = spawnSync("git", fetchArgs, {
    cwd: root,
    env: cleanGitEnv(),
  });
  if (fetched.status !== 0 || !hasCommit(root, commit)) {
    throw new Error(
      `Fetching the history of commit ${commit} from origin did not complete: ${String(fetched.stderr).trim()}. Run \`git ${fetchArgs.join(" ")}\` in ${root}, then rerun this spec.`,
    );
  }
}

function flagsAtCommit(root: string, commit: string): string[] {
  fetchCommitHistory(root, commit);
  const shown = spawnSync("git", ["show", `${commit}:${flagsAtCommitPath}`], {
    cwd: root,
    encoding: "utf8",
    env: cleanGitEnv(),
  });
  if (shown.status !== 0) {
    throw new Error(
      `Reading ${flagsAtCommitPath} at commit ${commit} from git failed: ${String(shown.stderr).trim()}. To fix: check that commit ${commit} is on origin and holds ${flagsAtCommitPath}, then rerun this spec.`,
    );
  }
  let parsed: unknown;
  try {
    parsed = parse(shown.stdout);
  } catch (error) {
    throw new Error(
      `${flagsAtCommitPath} at commit ${commit} is not valid YAML: ${error instanceof Error ? error.message : String(error)}. To fix: correct ${flagsAtCommitPath} at commit ${commit}, or change the commit in ${imageFlagsPath}, then rerun this spec.`,
    );
  }
  if (!isRecord(parsed) || !Array.isArray(parsed["flags"])) {
    throw new Error(
      `${flagsAtCommitPath} at commit ${commit} must hold a flags array. To fix: correct ${flagsAtCommitPath} at commit ${commit}, or change the commit in ${imageFlagsPath}, then rerun this spec.`,
    );
  }
  const names: string[] = [];
  for (const flag of parsed["flags"]) {
    if (!isRecord(flag) || typeof flag["name"] !== "string") {
      throw new Error(
        `${flagsAtCommitPath} at commit ${commit} must hold flags that each have a name. To fix: correct ${flagsAtCommitPath} at commit ${commit}, or change the commit in ${imageFlagsPath}, then rerun this spec.`,
      );
    }
    names.push(flag["name"]);
  }
  return names;
}

function approvedPublishShort(image: string, digest: string): string {
  const match = /:0\.1\.0_([0-9a-f]+)@sha256:/.exec(image);
  if (match?.[1] === undefined) {
    throw new Error(
      `${approvedImagesPath} gives the image ${image} for digest ${digest}, which has no :0.1.0_<short>@sha256: tag. To fix: give that approved image its publish tag, or correct the image in ${approvedImagesPath}, then rerun this spec.`,
    );
  }
  return match[1];
}

function commitForShort(root: string, short: string, digest: string): string {
  const resolved = spawnSync("git", ["rev-parse", `${short}^{commit}`], {
    cwd: root,
    encoding: "utf8",
    env: cleanGitEnv(),
  });
  if (resolved.status !== 0) {
    throw new Error(
      `Resolving the publish commit ${short} of the approved image ${digest} failed: ${String(resolved.stderr).trim()}. To fix: check that commit ${short} is on origin, then rerun this spec.`,
    );
  }
  return resolved.stdout.trim();
}

test("each pinned digest has an entry, and an unapproved digest is refused unless it is a named exception", async () => {
  const root = await findRoot();
  const entries = await readImageFlags(root);
  const entriesByDigest = new Map(
    entries.map((entry) => [entry.digest, entry]),
  );
  const pins = await findPins(root);
  const approved = await approvedAgentRuntimeImages(root);
  for (const pin of pins) {
    checkPinHasEntry(pin, entriesByDigest);
    checkDigestAllowed(pin.file, pin.digest, approved, namedExceptions);
  }
  for (const flagFile of await findFlagFiles(root)) {
    const environment =
      /^infra\/environments\/([^/]+)\/flags\/agent-runtime\.json$/.exec(
        flagFile,
      )?.[1];
    if (environment === undefined) {
      continue;
    }
    const environmentPins = pins.filter((pin) =>
      pin.file.startsWith(`infra/environments/${environment}/values/`),
    );
    const flagNames = flagNamesOf(
      flagFile,
      await readFile(join(root, flagFile), "utf8"),
    );
    for (const pin of environmentPins) {
      const entry = checkPinHasEntry(pin, entriesByDigest);
      for (const flagName of flagNames) {
        checkFlagDeclared(flagFile, flagName, pin.digest, entry.flagNames);
      }
    }
  }
  expect(namedExceptions).toContainEqual({
    digest:
      "sha256:0e539ed037fe6a4cedaa5d70506a0d3e1a2b8092336a4d9fbfaa115dd45d8816",
    reason:
      "kore-local pin, not in the approved list; commit read from the tags with crane digest",
  });

  const missingFile = "infra/environments/example/values/agent-runtime.yaml";
  const missingDigest = `sha256:${"1".repeat(64)}`;
  expect(() =>
    checkPinHasEntry({ file: missingFile, digest: missingDigest }, new Map()),
  ).toThrow(
    `${missingFile} pins ${missingDigest}, which has no entry in ${imageFlagsPath}. To fix: add an entry for ${missingDigest} to ${imageFlagsPath} with digest, commit, source and flagNames.`,
  );

  const unapprovedFile = "infra/environments/example/values/agent-runtime.yaml";
  const unapprovedDigest = `sha256:${"2".repeat(64)}`;
  expect(() =>
    checkDigestAllowed(unapprovedFile, unapprovedDigest, new Map(), []),
  ).toThrow(
    `${unapprovedFile} pins ${unapprovedDigest}, which is not in ${approvedImagesPath} and is not a named exception. To fix: approve the image in ${approvedImagesPath}, or add the digest and its reason to the named exceptions in ${specPath}.`,
  );
});

test("each entry lists the flags of its commit, and an approved digest has its publish commit", async () => {
  const root = await findRoot();
  const entries = await readImageFlags(root);
  const approved = await approvedAgentRuntimeImages(root);
  for (const entry of entries) {
    expect(entry.source).toMatch(/\S/);
    const names = flagsAtCommit(root, entry.commit);
    expect(entry.flagNames).toEqual(names);
    const image = approved.get(entry.digest);
    if (image !== undefined) {
      const short = approvedPublishShort(image, entry.digest);
      expect(commitForShort(root, short, entry.digest)).toBe(entry.commit);
    }
  }

  const flagFile = "infra/environments/example/flags/agent-runtime.json";
  const flagName = "agent-runtime.example-flag";
  const digest = `sha256:${"3".repeat(64)}`;
  expect(() => checkFlagDeclared(flagFile, flagName, digest, [])).toThrow(
    `${flagFile} names the flag ${flagName}, which the pinned image ${digest} does not declare. To fix: take ${flagName} out of ${flagFile}, or pin an image that declares it.`,
  );
});
