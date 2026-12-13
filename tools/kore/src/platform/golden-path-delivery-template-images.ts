import { readFile } from "node:fs/promises";
import type { Repository } from "../config/index.js";

const digestPattern = /^sha256:[0-9a-f]{64}$/;
const images = ["static-frontend", "kotlin-bff"] as const;
const prefix = "template image lock:";

type Entry = { image?: unknown; digest?: unknown };

function templateImages(lock: unknown) {
  const entries = (lock as { entries?: Record<string, Entry> } | null)?.entries;
  const errors: string[] = [];
  const result: Record<string, { image: string; digest: string }> = {};
  for (const name of images) {
    const entry = entries?.[name];
    if (typeof entry?.image !== "string" || entry.image === "") {
      errors.push(
        `${prefix} ${name} needs an image; pass the template-images.lock.json of the release that published it`,
      );
    } else if (
      typeof entry.digest !== "string" ||
      !digestPattern.test(entry.digest)
    ) {
      errors.push(
        `${prefix} ${name} digest must be sha256:<64 hex>, never a tag; republish the release`,
      );
    } else {
      result[name] = { image: entry.image, digest: entry.digest };
    }
  }
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  return result;
}

export async function lockedTemplateImages(
  repository: Repository,
  lockPath: string | undefined,
) {
  if (lockPath === undefined) {
    throw new Error(
      `--platform-template-lock <file> is required while platform-argocd-delivery is on in ${repository.environment.name}; pass the template-images.lock.json attached to the release`,
    );
  }
  let lock: unknown;
  try {
    lock = JSON.parse(await readFile(lockPath, "utf8"));
  } catch (error) {
    throw new Error(
      `--platform-template-lock ${lockPath} must be the template-images.lock.json of a release: ${String(error)}`,
    );
  }
  return templateImages(lock);
}
