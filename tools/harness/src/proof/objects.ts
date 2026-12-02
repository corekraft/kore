export interface RenderObject {
  kind: string;
  namespace: string;
  name: string;
  text: string;
}

const BEFORE_SEPARATOR = /(?=^---(?:\s|$))/m;
const KIND = /^kind:[ \t]*(.*)$/m;
const METADATA_NAME = /^ {2}name:[ \t]*(.*)$/;
const METADATA_NAMESPACE = /^ {2}namespace:[ \t]*(.*)$/;

function unquote(value: string): string {
  const trimmed = value.trim();
  const quoted = /^(["'])(.*)\1$/.exec(trimmed);
  return quoted?.[2] ?? trimmed;
}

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

export function splitObjects(render: string): RenderObject[] {
  return render.split(BEFORE_SEPARATOR).map((text) => ({
    kind: unquote(KIND.exec(text)?.[1] ?? ""),
    namespace: metadataValue(text, METADATA_NAMESPACE),
    name: metadataValue(text, METADATA_NAME),
    text,
  }));
}
