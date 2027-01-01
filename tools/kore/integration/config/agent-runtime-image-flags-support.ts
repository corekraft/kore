import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { parse } from "yaml";

export const imageFlagsPath =
  "tools/kore/integration/config/agent-runtime-image-flags.json";
export const specPath =
  "tools/kore/integration/config/agent-runtime-pinned-flags.spec.ts";
export const approvedImagesPath = "infra/catalog/approved-images.yaml";
const pinImagePattern =
  /(agent-runtime\/service|agent-runtime-service)@sha256:/;

export const namedExceptions = [
  {
    digest:
      "sha256:0e539ed037fe6a4cedaa5d70506a0d3e1a2b8092336a4d9fbfaa115dd45d8816",
    reason:
      "kore-local pin, not in the approved list; commit read from the tags with crane digest",
  },
] as const;

export type ImageFlagsEntry = {
  digest: string;
  commit: string;
  source: string;
  flagNames: string[];
};

export type Pin = { file: string; digest: string };

export type NamedException = { digest: string; reason: string };

export function isRecord(value: unknown): value is Record<string, unknown> {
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

export async function readImageFlags(root: string): Promise<ImageFlagsEntry[]> {
  const text = await readFile(join(root, imageFlagsPath), "utf8");
  return parseImageFlags(text);
}

export function checkPinHasEntry(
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

export function checkFlagDeclared(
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

export function checkDigestAllowed(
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

export async function findPins(root: string): Promise<Pin[]> {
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

export async function findFlagFiles(root: string): Promise<string[]> {
  return (await environmentFiles(root))
    .map((file) => `infra/environments/${file}`)
    .filter((file) =>
      /^infra\/environments\/[^/]+\/flags\/agent-runtime\.json$/.test(file),
    )
    .sort();
}

export function flagNamesOf(flagFile: string, text: string): string[] {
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

export async function approvedAgentRuntimeImages(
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
