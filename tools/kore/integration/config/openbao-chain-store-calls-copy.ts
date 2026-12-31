import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { localLoginPath } from "./openbao-chain-store-calls-environment.js";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
export const suborgRolesCopyPath =
  ".kore/tmp/store-calls/openbao-operator-login.yaml";
const otherSuborgRole =
  /auth\/kubernetes\/role\/secrets-api-(?!acme\b|globex\b)/g;

interface ValuesFile {
  server?: { ha?: { raft?: { config?: string } } };
}

export async function writeSuborgRolesCopy(): Promise<string> {
  const values = JSON.parse(
    await readFile(join(repoRoot, localLoginPath), "utf8"),
  ) as ValuesFile;
  const raft = values.server?.ha?.raft;
  if (raft === undefined || raft.config === undefined) {
    throw new Error(
      `The values file ${localLoginPath} has no server.ha.raft.config, so the store-calls test cannot make its copy with only the acme and globex suborg roles. Check that file, then run the spec again.`,
    );
  }
  raft.config = raft.config.replace(
    otherSuborgRole,
    "auth/kubernetes/role/renamed-out-of-suborgs-",
  );
  const target = join(repoRoot, suborgRolesCopyPath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, `${JSON.stringify(values, null, 2)}\n`);
  return suborgRolesCopyPath;
}
