import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type {
  IdentityChange,
  IdentityCommand,
  IdentityComparer,
  IdentityContext,
} from "./identity-check.js";

const canonicalYaml = "explode(.) | sort_keys(..)";
const embeddedStrings = `select(.apiVersion == "v1" and .kind == "ConfigMap" and (.data | tag == "!!map"))
  | .data[] | select((key | test("[.](yaml|yml|json)$")) and tag == "!!str")`;
const renderedDocuments = `${canonicalYaml} | {
  "embedded": [(${embeddedStrings}) | {"key": key, "source": .}],
  "manifest": (del(${embeddedStrings}) | to_json(0))
}`;

export function exitedWithFailure(error: unknown): boolean {
  return (
    error instanceof Error && "exitStatus" in error && error.exitStatus === 1
  );
}

export class ChartLinkError extends Error {
  readonly verdict = true;
}

interface RenderedDocument {
  manifest: string;
  embedded: { key: string; source: string }[];
}

export type HelmCommentScanner = (
  path: string,
  source: string,
) => { readonly lines: readonly number[] } | undefined;

export interface ChartFile {
  path: string;
  content: string;
}

export interface ChartRelease {
  name: string;
  namespace: string;
}

export interface ChartInstall {
  release: ChartRelease;
  layers: readonly string[];
}

export interface ChartWorkspace {
  dir: string;
  dispose: () => void;
}

export interface ChartMaterializer {
  materialize: (files: readonly ChartFile[]) => ChartWorkspace;
}

export const diskChartMaterializer: ChartMaterializer = {
  materialize(files) {
    const dir = mkdtempSync(join(tmpdir(), "identity-helm-"));
    for (const { path, content } of files) {
      const target = join(dir, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
    return {
      dir,
      dispose: () => rmSync(dir, { recursive: true, force: true }),
    };
  },
};

export class IdentityHelmComparer implements IdentityComparer {
  private readonly run: IdentityCommand;
  private readonly charts: ChartMaterializer;
  private readonly scan: HelmCommentScanner;

  constructor(
    run: IdentityCommand,
    charts: ChartMaterializer,
    scan: HelmCommentScanner,
  ) {
    this.run = run;
    this.charts = charts;
    this.scan = scan;
  }

  language(path: string): "helm" | null {
    return path.split("/").includes("templates") ? "helm" : null;
  }

  compare(
    { path, before, after }: IdentityChange,
    { base, head, readBlob }: IdentityContext,
  ): string | null {
    const beforeRoot = this.chartRoot(base, path);
    const afterRoot = this.chartRoot(head, path);
    if (beforeRoot !== afterRoot) {
      return "enclosing chart differs";
    }
    if (beforeRoot !== null) {
      const left = this.render(base, beforeRoot, path, readBlob);
      const right = this.render(head, beforeRoot, path, readBlob);
      if (left !== null && right !== null) {
        return this.sameDocuments(left, right)
          ? null
          : "rendered chart values differ";
      }
      if (left !== right) {
        return "chart renders at only one commit";
      }
    }
    return this.withoutCommentLines(path, readBlob(before)) ===
      this.withoutCommentLines(path, readBlob(after))
      ? null
      : "text outside comments differs";
  }

  renderChart(
    commit: string,
    root: string,
    values: readonly string[],
    readBlob: (id: string) => string,
    install?: ChartInstall,
  ): string {
    return this.helm(this.chartFiles(commit, root, readBlob), values, install);
  }

  private render(
    commit: string,
    root: string,
    path: string,
    readBlob: (id: string) => string,
  ): string | null {
    const files = this.chartFiles(commit, root, readBlob);
    if (!files.some((file) => file.path === path.slice(root.length))) {
      throw Object.assign(
        new Error(`${path} is not in the chart at ${commit}`),
        { verdict: true },
      );
    }
    try {
      return this.helm(files, []);
    } catch (error) {
      if (exitedWithFailure(error)) {
        return null;
      }
      throw error;
    }
  }

  private helm(
    files: ChartFile[],
    values: readonly string[],
    install?: ChartInstall,
  ): string {
    const { release, layers = [] } = install ?? {};
    const workspace = this.charts.materialize(files);
    try {
      return this.run("helm", [
        "template",
        release?.name ?? "identity-check",
        workspace.dir,
        "--namespace",
        release?.namespace ?? "identity-check",
        ...(release === undefined ? [] : ["--include-crds"]),
        ...layers.flatMap((layer) => ["--values", join(workspace.dir, layer)]),
        ...values,
      ]);
    } finally {
      workspace.dispose();
    }
  }

  private sameDocuments(left: string, right: string): boolean {
    const parse = (source: string) => this.parseYaml(source, renderedDocuments);
    const before = parse(left);
    const after = parse(right);
    if (before === after) {
      return true;
    }

    const documents = (output: string) =>
      output
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as RenderedDocument);
    const beforeDocs = documents(before);
    const afterDocs = documents(after);
    return (
      beforeDocs.length === afterDocs.length &&
      beforeDocs.every((doc, index) => {
        const other = afterDocs[index];
        return (
          other !== undefined &&
          doc.manifest === other.manifest &&
          doc.embedded.length === other.embedded.length &&
          doc.embedded.every(({ key, source }, entryIndex) => {
            const entry = other.embedded[entryIndex];
            if (entry?.key !== key) {
              return false;
            }
            if (entry.source === source) {
              return true;
            }
            const parsed = this.parseEmbedded(key, source);
            return (
              parsed !== null &&
              parsed === this.parseEmbedded(key, entry.source)
            );
          })
        );
      })
    );
  }

  private parseEmbedded(key: string, source: string): string | null {
    try {
      if (key.endsWith(".json")) {
        JSON.parse(source);
      }
      return this.parseYaml(source, canonicalYaml);
    } catch (error) {
      if (error instanceof SyntaxError || exitedWithFailure(error)) {
        return null;
      }
      throw error;
    }
  }

  private parseYaml(source: string, expression: string): string {
    return this.run("yq", ["-o=json", "-I=0", expression, "-"], source);
  }

  private withoutCommentLines(path: string, source: string): string {
    const comments = new Set(this.scan(path, source)?.lines);
    const lines = source.split(/(?<=\n)/u);
    const kept: string[] = [];
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index] ?? "";
      if (comments.has(index + 1)) {
        if (line.trimStart().startsWith("#") && !line.includes("{{")) {
          continue;
        }
        const end = this.standaloneTemplateCommentEnd(lines, index);
        if (end !== null) {
          index = end;
          continue;
        }
      }
      kept.push(line);
    }
    return kept.join("");
  }

  private standaloneTemplateCommentEnd(
    lines: readonly string[],
    start: number,
  ): number | null {
    if (!/^\s*\{\{(?:-\s+)?\/\*/u.test(lines[start] ?? "")) {
      return null;
    }
    for (let end = start; end < lines.length; end++) {
      const closing = /\*\/(?:\s+-)?\}\}(.*)/u.exec(lines[end] ?? "");
      if (closing) {
        return closing[1]?.trim() === "" ? end : null;
      }
    }
    return null;
  }

  private chartRoot(commit: string, path: string): string | null {
    const parts = path.split("/").slice(0, -1);
    for (let depth = parts.length; depth >= 0; depth--) {
      const root = parts
        .slice(0, depth)
        .map((part) => `${part}/`)
        .join("");
      const found = this.git(
        "ls-tree",
        "--name-only",
        "-z",
        commit,
        "--",
        `${root}Chart.yaml`,
      );
      if (found !== "") {
        return root;
      }
    }
    return null;
  }

  chartFiles(
    commit: string,
    root: string,
    readBlob: (id: string) => string,
  ): ChartFile[] {
    const scope = root === "" ? [] : ["--", root];
    return this.git("ls-tree", "-r", "-z", commit, ...scope)
      .split("\0")
      .filter((entry) => entry !== "")
      .map((entry) => {
        const [meta = "", path = ""] = entry.split("\t");
        const [mode, , blob = ""] = meta.split(" ");
        if (mode === "120000" || mode === "160000") {
          throw new ChartLinkError(
            `${path} is a link, not a regular chart file`,
          );
        }
        return { path: path.slice(root.length), content: readBlob(blob) };
      });
  }

  private git(...args: string[]): string {
    return this.run("git", ["--no-replace-objects", ...args]);
  }
}
