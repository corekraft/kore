import { ADR } from "./adr-pattern.js";
import { MARKER, PLAN, type TreeDeps } from "./findings.js";
import {
  DATE,
  LINK,
  frontmatter,
  isExternal,
  proseLines,
  resolve,
} from "./markdown.js";

export interface StaleDocument {
  document: string;
  verified: string;
  path: string;
  date: string;
}

export interface HistoryDeps extends TreeDeps {
  commitDate?(path: string): Promise<string | null>;
}

function dependenciesOf(deps: TreeDeps): Map<string, Set<string>> {
  const files = [...deps.files()].sort();
  const tracked = new Set(files);
  const dependencies = new Map<string, Set<string>>();
  const depend = (document: string, path: string) => {
    if (path === document || !tracked.has(path)) {
      return;
    }
    let paths = dependencies.get(document);
    if (!paths) {
      paths = new Set();
      dependencies.set(document, paths);
    }
    paths.add(path);
  };
  for (const file of files) {
    const text = deps.read(file);
    if (text === null) {
      continue;
    }
    if (PLAN.test(file) || ADR.test(file)) {
      for (const target of linkTargets(file, text)) {
        depend(file, target);
      }
    }
    if (file.endsWith(".md")) {
      continue;
    }
    for (const line of text.split("\n")) {
      const path = (MARKER.exec(line)?.[2] ?? "").replace(/[.,;:)]+$/, "");
      if (PLAN.test(path) || ADR.test(path)) {
        depend(path, file);
      }
    }
  }
  return dependencies;
}

function linkTargets(file: string, text: string): string[] {
  const targets: string[] = [];
  for (const { text: prose } of proseLines(text)) {
    for (const [, raw = ""] of prose.matchAll(LINK)) {
      const [pathPart] = raw.split("#", 1);
      const target =
        isExternal(raw) || !pathPart
          ? null
          : resolve(file, decodeURI(pathPart));
      if (target !== null) {
        targets.push(target);
      }
    }
  }
  return targets;
}

export async function staleDocuments(
  deps: HistoryDeps,
): Promise<StaleDocument[]> {
  const commitDate = deps.commitDate?.bind(deps);
  if (!commitDate) {
    return [];
  }
  const stale: StaleDocument[] = [];
  for (const [document, paths] of dependenciesOf(deps)) {
    const verified = frontmatter(document, deps.read(document) ?? "")?.keys.get(
      "last-verified",
    )?.value;
    if (!verified || !DATE.test(verified)) {
      continue;
    }
    let newest: { path: string; date: string } | null = null;
    for (const path of [...paths].sort()) {
      const date = await commitDate(path);
      if (date && (newest === null || date > newest.date)) {
        newest = { path, date };
      }
    }
    if (newest && newest.date > verified) {
      stale.push({ document, verified, ...newest });
    }
  }
  return stale.sort((a, b) => a.document.localeCompare(b.document));
}
