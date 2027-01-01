import { parseDocument, visit } from "yaml";

type Node = { [key: string]: unknown };

const isMap = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function hiddenCharacter(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  if (index === 0 && code === 0xfeff) {
    return false;
  }
  if (code === 0x0d) {
    return text.charCodeAt(index + 1) !== 0x0a;
  }
  if (code === 0x09 || code === 0x0a) {
    return false;
  }
  return (
    code < 0x20 ||
    code === 0x7f ||
    code === 0x85 ||
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0xfeff
  );
}

function hiddenCharacterProblems(file: string, text: string): string[] {
  const problems: string[] = [];
  let line = 1;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 0x0a) {
      line += 1;
    }
    if (hiddenCharacter(text, index)) {
      const hex = code.toString(16).toUpperCase().padStart(4, "0");
      problems.push(
        `${file}: line ${line} holds the character U+${hex}, which another YAML parser can read as a line break or hide; remove it`,
      );
    }
  }
  return problems;
}

function directiveProblems(file: string, text: string): string[] {
  const problems: string[] = [];
  for (const [index, raw] of text.split("\n").entries()) {
    const withoutCr = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const line =
      index === 0 && withoutCr.startsWith("\ufeff")
        ? withoutCr.slice(1)
        : withoutCr;
    if (line.startsWith("%")) {
      problems.push(
        `${file}: a YAML directive changes how the file is read; remove the line ${line}`,
      );
      continue;
    }
    const trimmed = line.trim();
    if (trimmed !== "" && !trimmed.startsWith("#")) {
      break;
    }
  }
  return problems;
}

export function rawTextProblems(file: string, text: string): string[] {
  return [
    ...hiddenCharacterProblems(file, text),
    ...directiveProblems(file, text),
  ];
}

function mergeKeyPaths(value: unknown, path: string[] = []): string[][] {
  if (Array.isArray(value)) {
    return value.flatMap((child, index) =>
      mergeKeyPaths(child, [...path, String(index)]),
    );
  }
  if (!isMap(value)) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    key === "<<" ? [[...path, key]] : mergeKeyPaths(child, [...path, key]),
  );
}

export function mergeKeyProblems(file: string, workflow: Node): string[] {
  return mergeKeyPaths(workflow).map((path) => {
    if (path[0] === "jobs" && path.length >= 3 && path[1] !== "<<") {
      return `${file}: job ${path[1]} uses the YAML merge key \`<<\`; write the job's keys out in full under the job and drop the merge key`;
    }
    const where = path.slice(0, -1).join(".") || "the top level";
    return `${file}: the YAML merge key \`<<\` appears under ${where}; write the keys out in full under ${where} and drop the merge key`;
  });
}

const YAML_ORG_TAG = "tag:yaml.org,2002:";

function tagSource(tag: string): string {
  return tag.startsWith(YAML_ORG_TAG)
    ? `!!${tag.slice(YAML_ORG_TAG.length)}`
    : tag;
}

function lineOf(text: string, offset: number): number {
  return text.slice(0, offset).split("\n").length;
}

export function nodeProblems(file: string, text: string): string[] {
  const doc = parseDocument(text, { merge: false, resolveKnownTags: false });
  const problems: string[] = [];
  visit(doc, {
    Node(_key, node) {
      if (node.tag === undefined) {
        return;
      }
      const source = tagSource(node.tag);
      const start = node.range?.[0] ?? 0;
      const at = text.lastIndexOf(source, start);
      const line = lineOf(text, at === -1 ? start : at);
      problems.push(
        `${file}: line ${line}: explicit YAML tag ${source}; write it without the tag`,
      );
    },
    Alias(_key, alias, ancestors) {
      const target = alias.resolve(doc);
      if (target === undefined || !ancestors.includes(target)) {
        return;
      }
      const line = lineOf(text, alias.range?.[0] ?? 0);
      problems.push(
        `${file}: line ${line}: alias *${alias.source} refers to its own anchor &${alias.source}, which it sits inside; remove the alias`,
      );
    },
  });
  return problems;
}
