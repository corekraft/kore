import { access, readdir } from "node:fs/promises";
import { join } from "node:path";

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

export async function knownDomainsUnder(root: string): Promise<string[]> {
  const folder = join(root, "docs", "domains");
  return knownDomains(
    () => listDomainFolders(folder),
    async (path) => {
      try {
        await access(join(folder, path));
        return true;
      } catch {
        return false;
      }
    },
  );
}

async function listDomainFolders(folder: string): Promise<string[]> {
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    throw new Error(
      `The domain folders could not be read at ${folder}. Check that the repository root holds a docs/domains folder, then deploy again.`,
    );
  }
}
