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
