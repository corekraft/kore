// Marked blocks of an issue body: the text between `<!-- <name>:start -->` and `<!-- <name>:end -->`.
// A write replaces only that text; everything outside the markers is kept byte for byte.

/** A block name: lowercase letters, digits and "-", starting with a letter, such as "lanes-status". */
export const BLOCK_NAME = /^[a-z][a-z0-9-]{0,63}$/;

/** GitHub's limit on an issue or pull request body, in characters. */
export const ISSUE_BODY_LIMIT = 65_536;

export interface IssueBlock {
  /** The block's name, as its markers spell it. */
  readonly name: string;
  /** The block's new text; blank lines at its start and end are not kept. */
  readonly content: string;
  readonly shorter?: readonly string[];
}

export type Spliced = { readonly body: string } | { readonly error: string };

interface Span {
  /** Where the text after the start marker begins. */
  readonly from: number;
  /** Where the end marker begins. */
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

/** Line endings read as LF, so a body GitHub re-saved with CRLF reads the same. */
function lf(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

/** The text a block holds once written: its content on lines of its own, or one line break when empty. */
function interiorOf(content: string): string {
  const trimmed = lf(content).replace(/^\n+/, "").replace(/\s+$/, "");
  return trimmed === "" ? "\n" : `\n${trimmed}\n`;
}

/** Where a block's markers sit, or the refusal that names the exact lines to add. */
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

/**
 * The body with each block's text replaced between its markers. Refused, with no body returned,
 * for an empty list, a repeated name, a name that is not one, or a marker that is missing,
 * repeated or out of order.
 */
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

/** The text a block holds in a body, read as LF, or undefined when its markers are not one well-formed pair. */
function blockText(body: string, name: string): string | undefined {
  const span = locate(body, name);
  return "error" in span ? undefined : lf(body.slice(span.from, span.to));
}

/** Every block name a body opens with a start marker. */
function markedNames(body: string): string[] {
  const names = new Set<string>();
  for (const match of body.matchAll(/<!-- ([a-z][a-z0-9-]{0,63}):start -->/g)) {
    names.add(match[1] ?? "");
  }
  return [...names];
}

/**
 * What a read-back body shows wrong, or undefined when it is right: each block this write owns
 * holds its content, and every other marked block in the body before the write is unchanged.
 */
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
