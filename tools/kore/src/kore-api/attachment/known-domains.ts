import { access, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";

export async function knownDomains(
  listFolders: () => Promise<readonly string[]>,
  exists: (path: string) => Promise<boolean>,
): Promise<string[]> {
  const names = await listFolders();
  const found: string[] = [];
  for (const name of names) {
    if (await exists(`${name}/CHARTER.md`)) {
      found.push(name);
    }
  }
  return found.sort();
}

export function knownDomainsUnder(root: string): Promise<string[]> {
  const folder = join(root, "docs", "domains");
  return knownDomains(
    () => listDomainFolders(folder),
    (path) => hasCharter(join(folder, path)),
  );
}

async function listDomainFolders(folder: string): Promise<string[]> {
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch (error) {
    throw unreadable(folder, error);
  }
}

async function hasCharter(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (codeOf(error) === "ENOENT") {
      return false;
    }
    throw unreadable(dirname(path), error);
  }
}

function unreadable(folder: string, error: unknown): Error {
  const reason = codeOf(error) ?? "an unknown error";
  return new Error(
    `The domain folder ${folder} cannot be read (${reason}). Make ${folder} readable to the deploy, then deploy again.`,
    { cause: error },
  );
}

function codeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    return typeof error.code === "string" ? error.code : undefined;
  }
  return undefined;
}
