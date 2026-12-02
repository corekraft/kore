export const BLOCK_NAME = /^[a-z][a-z0-9-]{0,63}$/;

export const ISSUE_BODY_LIMIT = 65_536;

export interface IssueBlock {
  readonly name: string;
  readonly content: string;
  readonly shorter?: readonly string[];
}

export type Spliced = { readonly body: string } | { readonly error: string };

interface Span {
  readonly from: number;
  readonly to: number;
}

function startOf(name: string): string {
  return `<!-- ${name}:start -->`;
}

function endOf(name: string): string {
  return `<!-- ${name}:end -->`;
}

function countOf(body: string, marker: string): number {
  return body.split(marker).length - 1;
}

function lf(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

function interiorOf(content: string): string {
  const trimmed = lf(content).replace(/^\n+/, "").replace(/\s+$/, "");
  return trimmed === "" ? "\n" : `\n${trimmed}\n`;
}

function locate(body: string, name: string): Span | { readonly error: string } {
  const start = startOf(name);
  const end = endOf(name);
  const starts = countOf(body, start);
  const ends = countOf(body, end);
  if (starts === 0 || ends === 0) {
    const needed = [
      ...(starts === 0 ? [start] : []),
      ...(ends === 0 ? [end] : []),
    ];
    return {
      error: `The issue body has no marker for block "${name}". Add ${needed.join(" and ")} on a line of its own where the block belongs, then rerun. Nothing was written.`,
    };
  }
  if (starts > 1 || ends > 1) {
    return {
      error: `The issue body has ${starts} "${start}" and ${ends} "${end}" markers for block "${name}"; keep exactly one of each so the block is unambiguous. Nothing was written.`,
    };
  }
  const from = body.indexOf(start) + start.length;
  const to = body.indexOf(end);
  if (to < from) {
    return {
      error: `In the issue body, "${end}" for block "${name}" sits above its "${start}". Move the end marker below the start marker, then rerun. Nothing was written.`,
    };
  }
  return { from, to };
}

function spliceOne(body: string, block: IssueBlock): Spliced {
  if (!BLOCK_NAME.test(block.name)) {
    return {
      error: `Block name "${block.name}" is not a name: use lowercase letters, digits and "-", starting with a letter, such as "lanes-status".`,
    };
  }
  const span = locate(body, block.name);
  if ("error" in span) {
    return span;
  }
  return {
    body:
      body.slice(0, span.from) +
      interiorOf(block.content) +
      body.slice(span.to),
  };
}

export function spliceBlocks(
  body: string,
  blocks: readonly IssueBlock[],
): Spliced {
  if (blocks.length === 0) {
    return { error: "No block was given, so there is nothing to write." };
  }
  const names = blocks.map((block) => block.name);
  if (new Set(names).size !== names.length) {
    return {
      error: `Block names must be unique in one write; got ${names.join(", ")}.`,
    };
  }
  let text = body;
  for (const block of blocks) {
    const next = spliceOne(text, block);
    if ("error" in next) {
      return next;
    }
    text = next.body;
  }
  return { body: text };
}

function blockText(body: string, name: string): string | undefined {
  const span = locate(body, name);
  return "error" in span ? undefined : lf(body.slice(span.from, span.to));
}

function markedNames(body: string): string[] {
  const names = new Set<string>();
  for (const match of body.matchAll(/<!-- ([a-z][a-z0-9-]{0,63}):start -->/g)) {
    names.add(match[1] ?? "");
  }
  return [...names];
}

export function blockMismatch(
  before: string,
  after: string,
  blocks: readonly IssueBlock[],
): string | undefined {
  for (const block of blocks) {
    if (blockText(after, block.name) !== interiorOf(block.content)) {
      return `the block "${block.name}" did not hold the new content when it was read back`;
    }
  }
  const owned = new Set(blocks.map((block) => block.name));
  for (const name of markedNames(before)) {
    if (
      !owned.has(name) &&
      blockText(after, name) !== blockText(before, name)
    ) {
      return `the marked block "${name}" changed when the body was read back`;
    }
  }
  return undefined;
}
