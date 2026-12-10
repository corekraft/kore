export type Span = [number, number];

export interface EntryMember {
  name: string;
  keyStart: number;
  valueStart: number;
  valueEnd: number;
}

export function entrySpans(text: string): Span[] {
  const stack: { open: string; start: number }[] = [];
  const spans: Span[] = [];
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (inString) {
      if (c === "\\") {
        i++;
      } else if (c === '"') {
        inString = false;
      }
    } else if (c === '"') {
      inString = true;
    } else if (c === "{" || c === "[") {
      stack.push({ open: c, start: i });
    } else if (c === "}" || c === "]") {
      const top = stack.pop();
      if (top?.open === "{" && stack.length === 2 && stack[1]?.open === "[") {
        spans.push([top.start, i + 1]);
      }
    }
  }
  return spans;
}

export function entryName(entry: string): unknown {
  try {
    return (JSON.parse(entry) as { name?: unknown }).name;
  } catch {
    return undefined;
  }
}

export function entryMembers(entry: string): EntryMember[] {
  const members: EntryMember[] = [];
  let index = skipSpace(entry, 1);
  while (index < entry.length && entry.charAt(index) !== "}") {
    if (entry.charAt(index) === ",") {
      index = skipSpace(entry, index + 1);
      continue;
    }
    const keyStart = index;
    const keyEnd = stringEnd(entry, keyStart);
    const name = JSON.parse(entry.slice(keyStart, keyEnd)) as string;
    const valueStart = skipSpace(entry, skipSpace(entry, keyEnd) + 1);
    const valueEnd = jsonValueEnd(entry, valueStart);
    members.push({ name, keyStart, valueStart, valueEnd });
    index = skipSpace(entry, valueEnd);
  }
  return members;
}

function skipSpace(text: string, index: number): number {
  let next = index;
  while (/\s/.test(text.charAt(next))) {
    next++;
  }
  return next;
}

function stringEnd(text: string, start: number): number {
  let index = start + 1;
  while (index < text.length && text.charAt(index) !== '"') {
    index += text.charAt(index) === "\\" ? 2 : 1;
  }
  return index + 1;
}

function jsonValueEnd(text: string, start: number): number {
  const first = text.charAt(start);
  if (first === '"') {
    return stringEnd(text, start);
  }
  if (first === "{" || first === "[") {
    return containerEnd(text, start);
  }
  let index = start;
  while (index < text.length && !",}]".includes(text.charAt(index))) {
    index++;
  }
  return start + text.slice(start, index).trimEnd().length;
}

function containerEnd(text: string, start: number): number {
  let depth = 0;
  let index = start;
  while (index < text.length) {
    const c = text.charAt(index);
    if (c === '"') {
      index = stringEnd(text, index) - 1;
    } else if (c === "{" || c === "[") {
      depth++;
    } else if (c === "}" || c === "]") {
      depth--;
      if (depth === 0) {
        return index + 1;
      }
    }
    index++;
  }
  return text.length;
}
