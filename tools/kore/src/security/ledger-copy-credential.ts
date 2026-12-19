import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  ACCESS_KEY_ID,
  SECRET_ACCESS_KEY,
  type S3Credentials,
} from "../cluster/index.js";

export const LEDGER_COPY_CREDENTIAL = "ledger-copy-write";

const keys = [ACCESS_KEY_ID, SECRET_ACCESS_KEY];
const shape = `the document must hold exactly ${keys.join(" and ")}; re-create the credential as docs/operations/ledger-offsite-copy.md describes, then rerun`;
const unset = `CREDENTIALS_DIRECTORY is not set, so systemd loaded no ${LEDGER_COPY_CREDENTIAL} credential`;

type Environment = Readonly<Record<string, string | undefined>>;

function credentialPath(env: Environment): string | undefined {
  const folder = env["CREDENTIALS_DIRECTORY"];
  return folder === undefined || folder === ""
    ? undefined
    : join(folder, LEDGER_COPY_CREDENTIAL);
}

export async function absentLedgerCopyCredential(
  env: Environment = process.env,
): Promise<string | undefined> {
  const path = credentialPath(env);
  if (path === undefined) {
    return unset;
  }
  try {
    await access(path);
    return undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return `no ${LEDGER_COPY_CREDENTIAL} credential at ${path}`;
    }
    throw error;
  }
}

export async function ledgerCopyCredentials(
  env: Environment = process.env,
): Promise<S3Credentials> {
  const path = credentialPath(env);
  if (path === undefined) {
    throw new Error(unset);
  }
  return parseLedgerCopyCredential(await readFile(path, "utf8"), path);
}

export function parseLedgerCopyCredential(
  text: string,
  path: string,
): S3Credentials {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    document = undefined;
  }
  if (
    typeof document !== "object" ||
    document === null ||
    Array.isArray(document)
  ) {
    throw new Error(`${path} is not one JSON object; ${shape}`);
  }
  const record = document as Record<string, unknown>;
  const extra = Object.keys(record).find((key) => !keys.includes(key));
  if (extra !== undefined) {
    throw new Error(`${path} holds the key ${extra}; ${shape}`);
  }
  for (const key of keys) {
    if (typeof record[key] !== "string" || record[key] === "") {
      throw new Error(`${key} in ${path} is missing or empty; ${shape}`);
    }
  }
  return {
    accessKeyId: record[ACCESS_KEY_ID] as string,
    secretAccessKey: record[SECRET_ACCESS_KEY] as string,
  };
}
