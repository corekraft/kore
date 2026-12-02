import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type {
  IdentityChange,
  IdentityCommand,
  IdentityComparer,
  IdentityContext,
} from "./identity-check.js";

export interface ChartFile {
  path: string;
  content: string;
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

  constructor(run: IdentityCommand, charts: ChartMaterializer) {
    this.run = run;
    this.charts = charts;
  }

  language(path: string): "helm" | null {
    return path.split("/").includes("templates") ? "helm" : null;
  }

  compare(
    { path }: IdentityChange,
    { base, head, readBlob }: IdentityContext,
  ): string | null {
    return this.render(base, path, readBlob) ===
      this.render(head, path, readBlob)
      ? null
      : "rendered chart values differ";
  }

  private render(
    commit: string,
    path: string,
    readBlob: (id: string) => string,
  ): string {
    const root = this.chartRoot(commit, path);
    const files = this.chartFiles(commit, root, readBlob);
    if (!files.some((file) => file.path === path.slice(root.length))) {
      throw new Error(`${path} is not in the chart at ${commit}`);
    }
    const workspace = this.charts.materialize(files);
    try {
      const output = this.run("helm", [
        "template",
        "identity-check",
        workspace.dir,
        "--namespace",
        "identity-check",
      ]);
      return this.run(
        "yq",
        ["-o=json", "-I=0", "explode(.) | sort_keys(..)", "-"],
        output,
      );
    } finally {
      workspace.dispose();
    }
  }

  private chartRoot(commit: string, path: string): string {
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
    throw new Error(`no Chart.yaml encloses ${path}`);
  }

  private chartFiles(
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
          throw new Error(`${path} is a link, not a regular chart file`);
        }
        return { path: path.slice(root.length), content: readBlob(blob) };
      });
  }

  private git(...args: string[]): string {
    return this.run("git", ["--no-replace-objects", ...args]);
  }
}
