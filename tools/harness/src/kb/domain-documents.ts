// A domain's CHARTER.md and CAPABILITIES.md front matter, and the context map's owns list (the platform charter), read into typed records. Each malformed field is a finding that names its file and its fix.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import type { TreeDeps } from "./findings.js";
import { readCapability, type Capability } from "./domain-capabilities.js";
import {
  documentProblems,
  entriesOf,
  listOf,
  type Entry,
} from "./domain-frontmatter.js";
import type { Flow } from "./flow-value.js";
import { finding, type Finding } from "./markdown.js";

export {
  CAPABILITY_STATUSES,
  type Capability,
  type CapabilityFlag,
  type CapabilityStatus,
} from "./domain-capabilities.js";

/** A charter: the domain's `owns:` globs over tracked paths. The platform charter is the context map's owns list. */
export interface Charter {
  file: string;
  domain: string;
  owns: string[];
}

/** Every domain document in the tree, with the problems found reading them and the status of each ADR the tree holds, by number. */
export interface DomainDocuments {
  charters: Charter[];
  capabilities: Capability[];
  problems: Finding[];
  adrs: Map<number, string>;
}

const CHARTER = /^docs\/domains\/([^/]+)\/CHARTER\.md$/;
const CAPABILITY_LIST = /^docs\/domains\/([^/]+)\/CAPABILITIES\.md$/;
// An ADR stays at the root or moves into its domain's folder; its number is global (ADR 0193).
const ADR_FILE =
  /^docs\/(?:decisions|domains\/[^/]+\/decisions)\/(\d{4})-[^/]*\.md$/;
/** The context map: its owns list is the platform charter, and it holds no capabilities. */
const CONTEXT_MAP = "docs/domains/context-map.md";
const PLATFORM = "platform";
const FIX_OWNS =
  'write owns as a flow list of globs over tracked paths, e.g. owns: ["tools/harness/src/kb/**"]';
const FIX_CAPABILITIES =
  "write capabilities as a flow list of capability maps, or capabilities: [] when the domain has none";

const isMap = (value: Flow): value is ReadonlyMap<string, Flow> =>
  value instanceof Map;

/** A charter's owns list: non-empty glob strings, and an empty list for a domain that owns nothing yet. */
function charterOf(
  file: string,
  domain: string,
  entries: Map<string, Entry>,
  problems: Finding[],
): Charter | null {
  const owns = entries.get("owns");
  if (owns === undefined) {
    problems.push(finding(file, 1, "frontmatter owns is missing", FIX_OWNS));
    return null;
  }
  const items = listOf(file, owns, FIX_OWNS, problems);
  if (items === null) {
    return null;
  }
  const globs = items.filter(
    (item): item is string => typeof item === "string" && item.trim() !== "",
  );
  if (globs.length !== items.length) {
    problems.push(
      finding(
        file,
        owns.line,
        "frontmatter owns has an entry that is not a non-empty glob",
        FIX_OWNS,
      ),
    );
    return null;
  }
  return { file, domain, owns: globs };
}

/** A domain's capability records from its capabilities list, each malformed one reported and left out. */
function capabilitiesOf(
  file: string,
  domain: string,
  entries: Map<string, Entry>,
  problems: Finding[],
  adrs: ReadonlyMap<number, string>,
): Capability[] {
  const entry = entries.get("capabilities");
  if (entry === undefined) {
    problems.push(
      finding(file, 1, "frontmatter capabilities is missing", FIX_CAPABILITIES),
    );
    return [];
  }
  const list = listOf(file, entry, FIX_CAPABILITIES, problems) ?? [];
  const capabilities: Capability[] = [];
  for (const item of list) {
    if (!isMap(item)) {
      problems.push(
        finding(
          file,
          entry.line,
          "frontmatter capabilities has an entry that is not a map",
          FIX_CAPABILITIES,
        ),
      );
      continue;
    }
    const read = readCapability(file, domain, entry.line, item, adrs);
    problems.push(...read.problems);
    if (read.capability !== null) {
      capabilities.push(read.capability);
    }
  }
  return capabilities;
}

/** Adds a capability; an id another file already defines is a problem on this file, and both records stay for the overlap checks. */
function admit(
  file: string,
  capability: Capability,
  line: number,
  result: DomainDocuments,
  definedIn: Map<string, string>,
): void {
  const first = definedIn.get(capability.id);
  if (first !== undefined) {
    result.problems.push(
      finding(
        file,
        line,
        `capability ${capability.id} is already defined in ${first}`,
        "give each capability an id no other domain uses",
      ),
    );
  } else {
    definedIn.set(capability.id, file);
  }
  result.capabilities.push(capability);
}

/** Reads one domain document into the result: a charter, or a capability list. */
function readDocument(
  file: string,
  text: string,
  result: DomainDocuments,
  definedIn: Map<string, string>,
): void {
  const entries = entriesOf(file, text, result.problems);
  if (entries === null) {
    return;
  }
  result.problems.push(...documentProblems(file, entries));
  const charterDomain =
    file === CONTEXT_MAP ? PLATFORM : CHARTER.exec(file)?.[1];
  if (charterDomain !== undefined) {
    const charter = charterOf(file, charterDomain, entries, result.problems);
    if (charter !== null) {
      result.charters.push(charter);
    }
    return;
  }
  const listDomain = CAPABILITY_LIST.exec(file)?.[1] ?? "";
  const line = entries.get("capabilities")?.line ?? 1;
  for (const capability of capabilitiesOf(
    file,
    listDomain,
    entries,
    result.problems,
    result.adrs,
  )) {
    admit(file, capability, line, result, definedIn);
  }
}

/** The status on an ADR's front matter, or undefined when the file has none. */
function adrStatusOf(text: string): string | undefined {
  const lines = text.split("\n");
  const close = lines.indexOf("---", 1);
  if (lines[0] !== "---" || close === -1) {
    return undefined;
  }
  const line = lines.slice(1, close).find((item) => item.startsWith("status:"));
  return line?.slice("status:".length).trim() || undefined;
}

/** The status of each ADR in the tree by number; a number defined twice keeps the first file in path order. */
function adrsOf(files: readonly string[], deps: TreeDeps): Map<number, string> {
  const adrs = new Map<number, string>();
  for (const file of files) {
    const number = ADR_FILE.exec(file)?.[1];
    const text = number === undefined ? null : deps.read(file);
    const status = text === null ? undefined : adrStatusOf(text);
    if (
      number !== undefined &&
      status !== undefined &&
      !adrs.has(Number(number))
    ) {
      adrs.set(Number(number), status);
    }
  }
  return adrs;
}

/** Every charter and capability list in the tree, read in path order so each finding is stable. */
export function readDomainDocuments(deps: TreeDeps): DomainDocuments {
  const files = [...deps.files()].sort();
  const result: DomainDocuments = {
    charters: [],
    capabilities: [],
    problems: [],
    adrs: adrsOf(files, deps),
  };
  const definedIn = new Map<string, string>();
  for (const file of files) {
    if (
      file !== CONTEXT_MAP &&
      !CHARTER.test(file) &&
      !CAPABILITY_LIST.test(file)
    ) {
      continue;
    }
    const text = deps.read(file);
    if (text !== null) {
      readDocument(file, text, result, definedIn);
    }
  }
  return result;
}
