import type { FileSystem } from "../runtime/index.js";
import { AdrError, DECISIONS, DOMAINS } from "./layout.js";

/** An ADR file name: its four-digit number, a dash, a slug and `.md`. */
const ADR_FILE = /^(\d{4})-.+\.md$/;

/** One numbered ADR file: its repository-relative path and its four-digit number. */
export interface AdrFile {
  path: string;
  number: string;
}

/** No ADR in either folder carries the number. */
export class AdrNotFoundError extends AdrError {
  constructor(readonly number: string) {
    super(
      `no ADR is numbered ${number} in ${DECISIONS} or ${DOMAINS}/*/decisions; check the number against docs/index.md.`,
    );
  }
}

/** More than one file carries the number, so the number names no single ADR. */
export class AdrDuplicateError extends AdrError {
  constructor(
    readonly number: string,
    readonly paths: readonly string[],
  ) {
    super(
      `ADR ${number} is in more than one file: ${paths.join(", ")}; renumber one so each ADR number names one file, then retry.`,
    );
  }
}

/** The four-digit form of an ADR number, from an integer or its digits. */
function fourDigits(number: number | string): string {
  const text = String(number);
  if (!/^\d{1,4}$/.test(text)) {
    throw new AdrError(
      `"${text}" is not an ADR number; give its digits, such as 193 or 0193.`,
    );
  }
  return text.padStart(4, "0");
}

/** The folders that hold ADRs: the root one, then each domain's that exists, in slug order. */
async function decisionFolders(
  fs: Pick<FileSystem, "isDirectory" | "readdir">,
  root: string,
): Promise<string[]> {
  const folders = [DECISIONS];
  if (!(await fs.isDirectory(`${root}/${DOMAINS}`))) {
    return folders;
  }
  for (const slug of (await fs.readdir(`${root}/${DOMAINS}`)).sort()) {
    const domain = `${DOMAINS}/${slug}`;
    if (!(await fs.isDirectory(`${root}/${domain}`))) {
      continue;
    }
    const folder = `${domain}/decisions`;
    if (await fs.isDirectory(`${root}/${folder}`)) {
      folders.push(folder);
    }
  }
  return folders;
}

/**
 * Every numbered ADR file in `docs/decisions` and in each
 * `docs/domains/<slug>/decisions`: the root folder first, then the domains in
 * slug order. Read-only; a new ADR's number is one past the highest listed.
 */
export async function adrFiles(
  fs: Pick<FileSystem, "isDirectory" | "readdir">,
  root: string,
): Promise<AdrFile[]> {
  const listed: AdrFile[] = [];
  for (const folder of await decisionFolders(fs, root)) {
    for (const file of (await fs.readdir(`${root}/${folder}`)).sort()) {
      const number = ADR_FILE.exec(file)?.[1];
      if (number !== undefined) {
        listed.push({ path: `${folder}/${file}`, number });
      }
    }
  }
  return listed;
}

/**
 * The repository-relative path of the ADR with the given number, searched in
 * `docs/decisions` and in each `docs/domains/<slug>/decisions`. Rejects with
 * AdrNotFoundError when no file carries the number, and with AdrDuplicateError
 * when more than one does. Read-only.
 */
export async function adrPathByNumber(
  fs: Pick<FileSystem, "isDirectory" | "readdir">,
  root: string,
  number: number | string,
): Promise<string> {
  const wanted = fourDigits(number);
  const found = (await adrFiles(fs, root))
    .filter((file) => file.number === wanted)
    .map((file) => file.path);
  const [only, ...rest] = found;
  if (only === undefined) {
    throw new AdrNotFoundError(wanted);
  }
  if (rest.length > 0) {
    throw new AdrDuplicateError(wanted, found);
  }
  return only;
}
