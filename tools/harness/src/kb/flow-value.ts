// A JSON-compatible YAML flow value: a list or a map, with quoted or bare scalars and a trailing comma wherever one is allowed. Front matter values beyond flat scalars are only this shape, so no YAML dependency is needed (AGENTS.md, Code).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

/** A parsed flow value: a scalar, a list, or a map from key to value. */
export type Flow = string | readonly Flow[] | ReadonlyMap<string, Flow>;

/** A flow value that is not well formed; the message says what is wrong. */
export class FlowError extends Error {}

/** Characters that end a bare scalar; a bare scalar never spans a line break. */
const BARE_STOPS = new Set([",", "[", "]", "{", "}", ":"]);

/** A double-quoted token's value under JSON's escapes, or undefined when the token is not a JSON string. */
function jsonString(token: string): string | undefined {
  try {
    const value: unknown = JSON.parse(token);
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Parse one flow value, the whole of `text` and nothing after it. */
export function parseFlow(text: string): Flow {
  return new FlowParser(text).document();
}

class FlowParser {
  private readonly text: string;
  private pos = 0;

  constructor(text: string) {
    this.text = text;
  }

  document(): Flow {
    const value = this.value();
    this.skipSpace();
    if (!this.atEnd()) {
      throw this.error(
        `unexpected ${JSON.stringify(this.peek())} after the value`,
      );
    }
    return value;
  }

  private value(): Flow {
    this.skipSpace();
    if (this.peek() === "[") {
      return this.list();
    }
    if (this.peek() === "{") {
      return this.map();
    }
    return this.scalar();
  }

  private list(): readonly Flow[] {
    this.pos++;
    const items: Flow[] = [];
    for (;;) {
      this.skipSpace();
      if (this.peek() === "]") {
        this.pos++;
        return items;
      }
      if (this.atEnd()) {
        throw this.error("the list is not closed");
      }
      items.push(this.value());
      if (this.separate("]", "list") === "end") {
        return items;
      }
    }
  }

  private map(): ReadonlyMap<string, Flow> {
    this.pos++;
    const entries = new Map<string, Flow>();
    for (;;) {
      this.skipSpace();
      if (this.peek() === "}") {
        this.pos++;
        return entries;
      }
      if (this.atEnd()) {
        throw this.error("the map is not closed");
      }
      const key = this.scalar();
      if (entries.has(key)) {
        throw this.error(`key ${key} appears twice`);
      }
      this.skipSpace();
      if (this.atEnd()) {
        throw this.error("the map is not closed");
      }
      if (this.peek() !== ":") {
        throw this.error(`expected : after ${key}`);
      }
      this.pos++;
      entries.set(key, this.value());
      if (this.separate("}", "map") === "end") {
        return entries;
      }
    }
  }

  /** After an item: a comma means another item may follow, the closing character ends the collection. */
  private separate(close: string, kind: string): "more" | "end" {
    this.skipSpace();
    if (this.atEnd()) {
      throw this.error(`the ${kind} is not closed`);
    }
    if (this.peek() === ",") {
      this.pos++;
      return "more";
    }
    if (this.peek() === close) {
      this.pos++;
      return "end";
    }
    throw this.error(
      `expected , or ${close} but found ${JSON.stringify(this.peek())}`,
    );
  }

  private scalar(): string {
    this.skipSpace();
    const first = this.peek();
    if (first === '"') {
      return this.doubleQuoted();
    }
    if (first === "'") {
      return this.singleQuoted();
    }
    const start = this.pos;
    while (
      !this.atEnd() &&
      !BARE_STOPS.has(this.peek()) &&
      this.peek() !== "\n"
    ) {
      this.pos++;
    }
    const bare = this.text.slice(start, this.pos).trim();
    if (bare === "") {
      throw this.error("expected a value");
    }
    return bare;
  }

  /** A JSON string, so its escapes are JSON's. */
  private doubleQuoted(): string {
    const start = this.pos;
    let end = start + 1;
    while (this.text.charAt(end) !== '"') {
      if (end >= this.text.length) {
        throw this.error("a quoted string is not closed");
      }
      end += this.text.charAt(end) === "\\" ? 2 : 1;
    }
    const token = this.text.slice(start, end + 1);
    this.pos = end + 1;
    const value = jsonString(token);
    if (value === undefined) {
      throw this.error(`invalid double-quoted string ${token}`);
    }
    return value;
  }

  /** A YAML single-quoted string, where a doubled quote stands for one quote. */
  private singleQuoted(): string {
    let value = "";
    let index = this.pos + 1;
    for (;;) {
      if (index >= this.text.length) {
        throw this.error("a quoted string is not closed");
      }
      const char = this.text.charAt(index);
      if (char !== "'") {
        value += char;
        index++;
      } else if (this.text.charAt(index + 1) === "'") {
        value += "'";
        index += 2;
      } else {
        this.pos = index + 1;
        return value;
      }
    }
  }

  private skipSpace(): void {
    while (!this.atEnd() && /\s/.test(this.peek())) {
      this.pos++;
    }
  }

  private peek(): string {
    return this.text.charAt(this.pos);
  }

  private atEnd(): boolean {
    return this.pos >= this.text.length;
  }

  private error(message: string): FlowError {
    return new FlowError(message);
  }
}
