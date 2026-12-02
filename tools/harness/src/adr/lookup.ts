import { posix } from "node:path";
import type { FileSystem } from "../runtime/index.js";
import {
  CLASSIFICATION,
  PLATFORM,
  parseClassification,
  type Classified,
} from "./classification.js";
import { AdrError, DECISIONS, DOMAINS } from "./layout.js";

const ADR_FILE = /^(\d{4})-.+\.md$/;

export interface AdrFile {
  path: string;
  number: string;
}

export class AdrNotFoundError extends AdrError {
  constructor(readonly number: string) {
    super(
      `no ADR is numbered ${number} in ${DECISIONS} or ${DOMAINS}/*/decisions; check the number against docs/index.md.`,
    );
  }
}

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

export class AdrHomeError extends AdrError {
  constructor(
    readonly number: string,
    readonly problem: string,
    readonly fix: string,
  ) {
    super(`${problem}; ${fix}.`);
  }
}

function fourDigits(number: number | string): string {
  const text = String(number);
  if (!/^\d{1,4}$/.test(text)) {
    throw new AdrError(
      `"${text}" is not an ADR number; give its digits, such as 193 or 0193.`,
    );
  }
  return text.padStart(4, "0");
}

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

function homeFolder(home: string): string {
  return home === PLATFORM ? DECISIONS : `${DOMAINS}/${home}/decisions`;
}

async function classified(
  fs: Pick<FileSystem, "exists" | "readFile">,
  root: string,
): Promise<readonly Classified[]> {
  const path = `${root}/${CLASSIFICATION}`;
  if (!(await fs.exists(path))) {
    throw new AdrError(
      `${CLASSIFICATION} does not exist; every ADR number needs an entry there with its home domain or platform (write-adr skill).`,
    );
  }
  return parseClassification(await fs.readFile(path));
}

function misplaced(
  number: string,
  path: string,
  home: string,
  folder: string,
): AdrHomeError {
  const problem = `ADR ${number} is in ${path}, but ${CLASSIFICATION} gives it home ${home}, whose folder is ${folder}`;
  const fix =
    posix.dirname(path) === DECISIONS
      ? `rerun harness adr move ${home}, which moves it there, then retry`
      : "move it into that folder with git mv, then retry";
  return new AdrHomeError(number, problem, fix);
}

export async function adrPathByNumber(
  fs: Pick<FileSystem, "exists" | "isDirectory" | "readdir" | "readFile">,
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
  const entry = (await classified(fs, root)).find(
    (item) => item.number === wanted,
  );
  if (entry === undefined) {
    throw new AdrHomeError(
      wanted,
      `ADR ${wanted} is in ${only}, but ${CLASSIFICATION} has no entry for it`,
      "add its number with its home domain or platform (write-adr skill), then retry",
    );
  }
  const folder = homeFolder(entry.home);
  if (posix.dirname(only) === folder) {
    return only;
  }
  throw misplaced(wanted, only, entry.home, folder);
}
