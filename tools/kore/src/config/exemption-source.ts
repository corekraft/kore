// ADR: 0066 (exemption by name)
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { adrHomes, CLASSIFICATION, PLATFORM } from "./adr-classification.js";
import type {
  ConstraintExemptions,
  ExemptionSource,
  ListedExemption,
} from "./exemption-check.js";

/** Runs a read, naming the path and the fix when it does not exist. */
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

/** A folder's entries, or none when it or the path is not a folder; any other read error is rethrown. */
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

/** One numbered ADR file: its repository path, the folder it sits in and its four-digit number. */
interface AdrFile {
  path: string;
  folder: string;
  number: string;
}

/** The items of a one-line YAML flow list's body. */
function flowList(body: string | undefined): string[] {
  return (body ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Reads the exemption inputs from a repository checkout. */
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
            .filter(Boolean),
        };
      }),
    );
  }

  async listed(): Promise<ListedExemption[]> {
    const path = join(this.root, "infra/catalog/gatekeeper-exemptions.yaml");
    const text = await reading(path, () => readFile(path, "utf8"));
    return (JSON.parse(text) as { exemptions: ListedExemption[] }).exemptions;
  }

  /**
   * The ADR's status, resolved only in its classified home (ADR 0193): docs/decisions
   * for platform, else docs/domains/<slug>/decisions. Undefined when no file carries
   * the number; a file outside its home, or a number with no classification entry, is refused.
   */
  async adrStatus(adr: number): Promise<string | undefined> {
    const number = String(adr).padStart(4, "0");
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

  /** Each ADR number's classified home, read from the classification list; refuses a checkout without one. */
  private async homes(): Promise<Map<string, string>> {
    const path = join(this.root, CLASSIFICATION);
    return adrHomes(await reading(path, () => readFile(path, "utf8")));
  }

  /** Every numbered ADR file in docs/decisions and in each docs/domains/<slug>/decisions, read-only. */
  private async adrFiles(): Promise<AdrFile[]> {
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
    return flowList(/^staticPassNamespaces:\s*\[([^\]]*)\]/m.exec(text)?.[1]);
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
    );
  }
}
