import { codeLineCount } from "./code-lines.js";
import type { ChangedFile } from "./diff.js";
import type { Api } from "./manifest-source.js";
import { mapLimited } from "./map-limited.js";

export const LENGTH_LIMIT = 300;

export interface AuditFinding {
  item: string;
  file: string;
  line?: number;
  detail: string;
  fix: string;
  gate?: string;
  flags?: string;
}

const RAW = ["api", "-H", "Accept: application/vnd.github.raw"] as const;

const LINT_SCOPE =
  /^tools\/(?:harness\/(?:src|tests|integration)|kore\/(?:src|integration))\/.+\.ts$/;

const READ_CONCURRENCY = 8;

const FIX =
  "split it into smaller modules, or move a fixture only one spec uses into a <name>-support.ts beside it (docs/guides/contributor.md)";

export async function lengthAudit(
  api: Api,
  repo: string,
  headSha: string,
  files: readonly ChangedFile[],
): Promise<AuditFinding[]> {
  const targets = files.filter((f) => !f.deleted && LINT_SCOPE.test(f.path));
  const counted = await mapLimited(targets, READ_CONCURRENCY, async (f) => {
    const text = await api([
      ...RAW,
      `repos/${repo}/contents/${f.path}?ref=${headSha}`,
    ]);
    return { file: f.path, count: codeLineCount(text) };
  });
  return counted
    .filter(({ count }) => count > LENGTH_LIMIT)
    .map(({ file, count }) => ({
      item: "file-length",
      file,
      detail: `${count} non-blank, non-comment lines; the limit is ${LENGTH_LIMIT}`,
      fix: FIX,
    }));
}
