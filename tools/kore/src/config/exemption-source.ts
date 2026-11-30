// ADR: 0066 (exemption by name)
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  ConstraintExemptions,
  ExemptionSource,
  ListedExemption,
} from "./exemption-check.js";

/** Whether a failed read names a path that does not exist. */
function isMissing(error: unknown): boolean {
  return (error as { code?: unknown }).code === "ENOENT";
}

/** Runs a read, naming the path and the fix when it does not exist. */
async function reading<T>(path: string, read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isMissing(error)) {
      throw new Error(
        `exemption check: ${path} does not exist; run kore from a full repository checkout`,
      );
    }
    throw error;
  }
}

/** A folder's entry names, or none when the folder does not exist. */
async function namesIn(folder: string): Promise<string[]> {
  return readdir(folder).catch((error: unknown) => {
    if (isMissing(error)) {
      return [];
    }
    throw error;
  });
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
   * The status of the ADR with this number, read from the one file that holds
   * it in docs/decisions/ or a domain's decisions/ folder; undefined when none
   * does, an error when more than one does.
   */
  async adrStatus(adr: number): Promise<string | undefined> {
    const number = String(adr).padStart(4, "0");
    const main = join(this.root, "docs/decisions");
    const found = (await reading(main, () => readdir(main)))
      .filter((f) => f.startsWith(`${number}-`))
      .map((f) => join(main, f));
    for (const folder of await this.domainDecisionFolders()) {
      const names = await namesIn(folder);
      found.push(
        ...names
          .filter((f) => f.startsWith(`${number}-`))
          .map((f) => join(folder, f)),
      );
    }
    if (found.length > 1) {
      throw new Error(
        `exemption check: ADR ${number} is in more than one file: ${found.join(", ")}; keep one`,
      );
    }
    const [file] = found;
    if (file === undefined) {
      return undefined;
    }
    const text = await readFile(file, "utf8");
    return /^status:\s*(\S+)/m.exec(text)?.[1];
  }

  /** Each domain's decisions/ folder under docs/domains/, in name order. */
  private async domainDecisionFolders(): Promise<string[]> {
    const domains = join(this.root, "docs/domains");
    const entries = await readdir(domains, { withFileTypes: true }).catch(
      (error: unknown) => {
        if (isMissing(error)) {
          return [];
        }
        throw error;
      },
    );
    return entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
      .map((name) => join(domains, name, "decisions"));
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
