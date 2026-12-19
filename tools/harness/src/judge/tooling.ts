import { isDeepStrictEqual } from "node:util";
import type { ChangedFile, TrailLine } from "./diff.js";

const TOOLING_PATH =
  /^(tools\/harness\/|tools\/undercurrent-byte-check\/|\.claude\/|skills\/|\.codex\/skills\/|tools\/kore\/(tests\/|\.husky\/|scripts\/|[^/]+\.config\.[^/]+$)|tools\/kore\/integration\/|tools\/kore\/integration-setup\.ts$|tools\/kore\/\.oxlintrc\.json$|sgconfig\.yml$|ast-grep\/|infra\/policies\/semgrep\/|\.github\/workflows\/(check|evidence|full|nightly|integration)\.yml$|\.github\/workflows\/release\.yaml$|\.github\/workflows\/pr-declaration\.yml$|\.github\/workflows\/live\.yml$|\.mise\.toml$|\.github\/rulesets\/[^/]+\.json$|\.github\/ISSUE_TEMPLATE\/[^/]+\.ya?ml$)/;

const TEST_SUPPORT =
  /^tools\/kore\/src\/(testing\/|.*(\.fixtures\.ts|-fixtures\.ts|-support\.ts|\.live\.ts)$)/;

const MEASUREMENT_HELPER =
  /^tools\/kore\/src\/platform\/(footprint-measurement|footprint-parse|footprint-verdict|ingress-host-parse|ingress-host|ingress-rated-measurement|ingress-measurement|route-load|golden-path-routes|golden-path-scale-check)\.ts$/;

const UNCONVERTED = /(^|\/)unconverted\.txt$/;
const INFRA_TEST_FOLDER =
  /^infra\/(?:policies\/gatekeeper|observability\/config|apis\/postgresql)\/tests\//;
const RENDERED_TEMPLATE = /(^|\/)templates\//;
export const MANIFEST = "tools/kore/package.json";
export const VERSIONS = "infra/catalog/versions.yaml";
const GITIGNORE = ".gitignore";
const LOCKFILE = "tools/kore/package-lock.json";
const ROOT_TOOLING_SECTION = /^ {6}"devDependencies"\s*:/;
const ROOT_KEY = /^ {6}"[^"]+"\s*:/;
const PACKAGE_ENTRY = /^ {4}"(node_modules\/[^"]*|)"\s*:\s*\{/;
const STRAY_KEY = /^( {2}"[^"]*"| {4}"[^"]*"|\s*"node_modules\/[^"]*")\s*:/;
const ENTRY_CLOSE = /^ {4}\}/;
const DEV_ONLY = /^\s*"dev"\s*:\s*true\b/;

function withoutToolingSections(
  text: string,
): Record<string, unknown> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return undefined;
  }
  const rest: Record<string, unknown> = { ...parsed };
  delete rest["scripts"];
  delete rest["devDependencies"];
  return rest;
}

function manifestIsTooling(file: ChangedFile): boolean {
  const { before, after } = file.sides ?? {};
  if (file.trail.length === 0 || before === undefined || after === undefined) {
    return false;
  }
  const rest = withoutToolingSections(before);
  return (
    rest !== undefined && isDeepStrictEqual(rest, withoutToolingSections(after))
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseObject(text: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return isPlainObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function onlyAdds(before: unknown, after: unknown): boolean {
  return (
    isPlainObject(before) &&
    isPlainObject(after) &&
    Object.keys(before).every(
      (key) => key in after && isDeepStrictEqual(before[key], after[key]),
    )
  );
}

function actionsAreTooling(before: unknown, after: unknown): boolean {
  if (before === undefined) {
    return after === undefined || isPlainObject(after);
  }
  return isPlainObject(before) && isPlainObject(after);
}

function versionsIsTooling(file: ChangedFile): boolean {
  const { before, after } = file.sides ?? {};
  if (before === undefined || after === undefined) {
    return false;
  }
  const was = parseObject(before);
  const now = parseObject(after);
  if (was === undefined || now === undefined) {
    return false;
  }
  const { tools: wasTools, actions: wasActions, ...wasRest } = was;
  const { tools: nowTools, actions: nowActions, ...nowRest } = now;
  return (
    isDeepStrictEqual(wasRest, nowRest) &&
    onlyAdds(wasTools, nowTools) &&
    actionsAreTooling(wasActions, nowActions)
  );
}

class Entry {
  private name: string | undefined;
  private headerChanged = false;
  private dev = false;
  private touched = false;
  private rootSection: boolean | undefined;

  reset(): void {
    this.name = undefined;
    this.headerChanged = false;
    this.dev = false;
    this.touched = false;
    this.rootSection = undefined;
  }

  settled(): boolean {
    return this.name === undefined || !this.touched || this.dev;
  }

  open(line: TrailLine, name: string): void {
    this.reset();
    this.name = name;
    this.headerChanged = line.kind !== "context";
    this.touched = this.headerChanged;
  }

  take({ kind, text }: TrailLine): boolean {
    if (this.name === "") {
      return this.takeRoot(kind, text);
    }
    if (DEV_ONLY.test(text) && (kind === "context" || this.headerChanged)) {
      this.dev = true;
    }
    if (kind !== "context") {
      if (this.name === undefined) {
        return false;
      }
      this.touched = true;
    }
    return true;
  }

  private takeRoot(kind: TrailLine["kind"], text: string): boolean {
    if (ROOT_KEY.test(text)) {
      this.rootSection = ROOT_TOOLING_SECTION.test(text);
    }
    return kind === "context" || this.rootSection === true;
  }
}

function lockfileIsTooling(trail: readonly TrailLine[]): boolean {
  if (trail.length === 0) {
    return false;
  }
  const entry = new Entry();
  for (const line of trail) {
    const header = PACKAGE_ENTRY.exec(line.text)?.[1];
    const stray = header === undefined && STRAY_KEY.test(line.text);
    if ((line.start || header !== undefined || stray) && !entry.settled()) {
      return false;
    }
    if (line.start) {
      entry.reset();
    }
    if (header !== undefined) {
      entry.open(line, header);
    } else if (stray) {
      if (line.kind !== "context") {
        return false;
      }
      entry.reset();
    } else if (!entry.take(line)) {
      return false;
    } else if (ENTRY_CLOSE.test(line.text)) {
      if (!entry.settled()) {
        return false;
      }
      entry.reset();
    }
  }
  return entry.settled();
}

const isInfraTestFolder = (path: string) =>
  INFRA_TEST_FOLDER.test(path) && !RENDERED_TEMPLATE.test(path);

const pathIsTooling = (path: string) =>
  TOOLING_PATH.test(path) ||
  TEST_SUPPORT.test(path) ||
  MEASUREMENT_HELPER.test(path) ||
  UNCONVERTED.test(path) ||
  isInfraTestFolder(path);

const WORKFLOW_FILE = /^\.github\/workflows\/[^/]+\.ya?ml$/;
const ON_KEY = /^["']?on["']?\s*:(.*)$/;
const BLOCK_ITEM = /^- (.*)$/;
const BLOCK_KEY = /^([a-z_]+)\s*:/;

const indentOf = (line: string) => line.length - line.trimStart().length;

const bare = (text: string) => text.replace(/\s+#.*$/, "").trim();

function triggerName(text: string | undefined): string | undefined {
  return /^["']?([a-z_]+)["']?$/.exec(bare(text ?? ""))?.[1];
}

function namesOf(items: readonly (string | undefined)[]): string[] | undefined {
  const names = items.map(triggerName);
  return names.every((name): name is string => name !== undefined)
    ? names
    : undefined;
}

function blockItems(lines: readonly string[]): (string | undefined)[] {
  const body: string[] = [];
  for (const line of lines) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) {
      continue;
    }
    if (!/^\s/.test(line)) {
      break;
    }
    body.push(line);
  }
  const indent = indentOf(body[0] ?? "");
  return body
    .filter((line) => indentOf(line) === indent)
    .map((line) => {
      const text = line.trim();
      return BLOCK_ITEM.exec(text)?.[1] ?? BLOCK_KEY.exec(text)?.[1];
    });
}

function triggersOf(lines: readonly string[]): string[] | undefined {
  const at = lines.findIndex((line) => ON_KEY.test(line));
  if (at === -1 || lines.slice(at + 1).some((line) => ON_KEY.test(line))) {
    return undefined;
  }
  const inline = bare(ON_KEY.exec(lines[at] ?? "")?.[1] ?? "");
  if (inline !== "") {
    const flow = inline.startsWith("[") && inline.endsWith("]");
    return namesOf(flow ? inline.slice(1, -1).split(",") : [inline]);
  }
  return namesOf(blockItems(lines.slice(at + 1)));
}

function isDispatchOnlyWorkflow(file: ChangedFile): boolean {
  if (!WORKFLOW_FILE.test(file.path) || file.status !== "added") {
    return false;
  }
  return isDeepStrictEqual(triggersOf(file.after.map((line) => line.text)), [
    "workflow_dispatch",
  ]);
}

export function isTooling(file: ChangedFile): boolean {
  if (file.path !== file.previousPath) {
    return pathIsTooling(file.path) && pathIsTooling(file.previousPath);
  }
  if (file.path === MANIFEST) {
    return manifestIsTooling(file);
  }
  if (file.path === VERSIONS) {
    return versionsIsTooling(file);
  }
  if (file.path === GITIGNORE) {
    return true;
  }
  if (file.path === LOCKFILE) {
    return lockfileIsTooling(file.trail);
  }
  return pathIsTooling(file.path) || isDispatchOnlyWorkflow(file);
}
