import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { adrHomes, CLASSIFICATION, PLATFORM } from "./adr-classification.js";
import type {
  ConstraintExemptions,
  ExemptionSource,
  ListedExemption,
} from "./exemption-check.js";

async function reading<T>(path: string, read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if ((error as { code?: unknown }).code === "ENOENT") {
      throw new Error(
        `exemption check: ${path} does not exist; run kore from a full repository checkout`,
      );
    }
    throw error;
  }
}

async function listIfPresent(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return [];
    }
    throw error;
  }
}

interface AdrFile {
  path: string;
  folder: string;
  number: string;
}

function flowList(body: string | undefined): string[] {
  return (body ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const BLOCK_LIST =
  /^[ \t]*\n(?:[ \t]*\n)*([ \t]*)- .*(?:\n(?:[ \t]*\n)*\1- .*)*/;

function blockList(text: string, key: RegExp): string[] {
  const start = key.exec(text);
  if (start === null) {
    return [];
  }
  const rest = text.slice(start.index + start[0].length);
  return (BLOCK_LIST.exec(rest)?.[0] ?? "")
    .split("\n")
    .map((item) => item.trim().replace(/^- /, ""))
    .filter(Boolean);
}

export class FileExemptionSource implements ExemptionSource {
  constructor(private readonly root: string) {}

  async constraints(): Promise<ConstraintExemptions[]> {
    const dir = join(this.root, "infra/policies/gatekeeper/constraints");
    const names = (await reading(dir, () => readdir(dir)))
      .filter((f) => f.endsWith(".yaml"))
      .sort();
    return Promise.all(
      names.map(async (file) => {
        const text = await readFile(join(dir, file), "utf8");
        const list = /exemptNamespaces:\s*\[([^\]]*)\]/.exec(text)?.[1] ?? "";
        return {
          kind: /^kind:\s*(\S+)/m.exec(text)?.[1] ?? "",
          name: /metadata:\s*\{\s*name:\s*([\w-]+)/.exec(text)?.[1] ?? "",
          exemptNamespaces: list
            .split(",")
            .map((ns) => ns.trim())
            .filter(Boolean)
            .concat(blockList(text, /exemptNamespaces:/)),
        };
      }),
    );
  }

  async listed(): Promise<ListedExemption[]> {
    const path = join(this.root, "infra/catalog/gatekeeper-exemptions.yaml");
    const text = await reading(path, () => readFile(path, "utf8"));
    return (JSON.parse(text) as { exemptions: ListedExemption[] }).exemptions;
  }

  private readonly statuses = new Map<string, Promise<string | undefined>>();
  private homesRead?: Promise<Map<string, string>>;
  private adrFilesRead?: Promise<AdrFile[]>;

  async adrStatus(adr: number): Promise<string | undefined> {
    const number = String(adr).padStart(4, "0");
    let status = this.statuses.get(number);
    if (status === undefined) {
      status = this.readAdrStatus(number);
      this.statuses.set(number, status);
    }
    return status;
  }

  private async readAdrStatus(number: string): Promise<string | undefined> {
    const homes = await this.homes();
    const file = (await this.adrFiles()).find((f) => f.number === number);
    if (file === undefined) {
      return undefined;
    }
    const home = homes.get(number);
    if (home === undefined) {
      throw new Error(
        `exemption check: ADR ${number} is in ${file.path}, but ${CLASSIFICATION} has no entry for it; add its number with its home domain or platform (write-adr skill), then retry`,
      );
    }
    const folder =
      home === PLATFORM ? "docs/decisions" : `docs/domains/${home}/decisions`;
    if (file.folder !== folder) {
      const fix =
        file.folder === "docs/decisions"
          ? `run harness adr move ${home}, which moves it there, then retry`
          : "move it into that folder with git mv, then retry";
      throw new Error(
        `exemption check: ADR ${number} is in ${file.path}, but ${CLASSIFICATION} gives it home ${home}, whose folder is ${folder}; ${fix}`,
      );
    }
    const text = await readFile(join(this.root, file.path), "utf8");
    return /^status:\s*(\S+)/m.exec(text)?.[1];
  }

  private homes(): Promise<Map<string, string>> {
    this.homesRead ??= this.readHomes();
    return this.homesRead;
  }

  private async readHomes(): Promise<Map<string, string>> {
    const path = join(this.root, CLASSIFICATION);
    return adrHomes(await reading(path, () => readFile(path, "utf8")));
  }

  private adrFiles(): Promise<AdrFile[]> {
    this.adrFilesRead ??= this.listAdrFiles();
    return this.adrFilesRead;
  }

  private async listAdrFiles(): Promise<AdrFile[]> {
    const folders = ["docs/decisions"];
    for (const slug of (
      await listIfPresent(join(this.root, "docs/domains"))
    ).sort()) {
      folders.push(`docs/domains/${slug}/decisions`);
    }
    const files: AdrFile[] = [];
    for (const folder of folders) {
      for (const name of await listIfPresent(join(this.root, folder))) {
        const number = /^(\d{4})-.+\.md$/.exec(name)?.[1];
        if (number !== undefined) {
          files.push({ path: `${folder}/${name}`, folder, number });
        }
      }
    }
    return files;
  }

  async applicationNamespaces(): Promise<string[]> {
    const dir = join(this.root, "apps");
    const entries = await reading(dir, () =>
      readdir(dir, { withFileTypes: true }),
    );
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  }

  async staticPassNamespaces(): Promise<string[]> {
    const path = join(this.root, "infra/charts/image-policy/values.yaml");
    const text = await reading(path, () => readFile(path, "utf8"));
    return flowList(
      /^staticPassNamespaces:\s*\[([^\]]*)\]/m.exec(text)?.[1],
    ).concat(blockList(text, /^staticPassNamespaces:/m));
  }

  async gateWriters(): Promise<string[]> {
    const path = join(
      this.root,
      "infra/charts/admission-gate/templates/rbac.yaml",
    );
    const text = await reading(path, () => readFile(path, "utf8"));
    return flowList(
      /resources:\s*\[koreapplicationadmission\]\s*resourceNames:\s*\[([^\]]*)\]/.exec(
        text,
      )?.[1],
    ).concat(
      blockList(
        text,
        /resources:\s*\[koreapplicationadmission\]\s*resourceNames:/,
      ),
    );
  }
}
