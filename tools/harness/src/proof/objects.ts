// The objects of a rendered multi-document manifest (the helm template output), each with its identity.
// Pure: the render text comes in; nothing is read from disk. The identity is read from the lines of
// each document, not from a YAML parser, so the package keeps no YAML dependency.

/** One document of a render: its identity, and its exact text, framing and comments included. */
export interface RenderObject {
  kind: string;
  namespace: string;
  name: string;
  text: string;
}

/** Splits before each document separator, a line that starts with `---`, so no text is lost. */
const BEFORE_SEPARATOR = /(?=^---(?:\s|$))/m;
/** A top-level `kind:`, unindented. */
const KIND = /^kind:[ \t]*(.*)$/m;
/** A `name:` or `namespace:` two spaces in, which is directly under `metadata:`. */
const METADATA_NAME = /^ {2}name:[ \t]*(.*)$/;
const METADATA_NAMESPACE = /^ {2}namespace:[ \t]*(.*)$/;

/** A value with one pair of matching quotes removed, and surrounding spaces trimmed. */
function unquote(value: string): string {
  const trimmed = value.trim();
  const quoted = /^(["'])(.*)\1$/.exec(trimmed);
  return quoted?.[2] ?? trimmed;
}

/** The first `metadata:` line matched by the pattern, found only inside the metadata block, so a deeper key never matches. */
function metadataValue(text: string, pattern: RegExp): string {
  let inMetadata = false;
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) {
      inMetadata = line.startsWith("metadata:");
      continue;
    }
    const match = inMetadata ? pattern.exec(line) : null;
    if (match) {
      return unquote(match[1] ?? "");
    }
  }
  return "";
}

/**
 * Splits a render into its documents, each keeping its own `---` line and comments, so the
 * documents' texts joined together are the render itself. A render with no separator is one object.
 */
export function splitObjects(render: string): RenderObject[] {
  return render.split(BEFORE_SEPARATOR).map((text) => ({
    kind: unquote(KIND.exec(text)?.[1] ?? ""),
    namespace: metadataValue(text, METADATA_NAMESPACE),
    name: metadataValue(text, METADATA_NAME),
    text,
  }));
}
