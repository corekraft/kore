interface AssistantEntry {
  id: string;
  content: unknown[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function assistantOf(line: string): AssistantEntry | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!isObject(value) || value["type"] !== "assistant") {
    return undefined;
  }
  const message = value["message"];
  if (!isObject(message) || typeof message["id"] !== "string") {
    return undefined;
  }
  const content = message["content"];
  return {
    id: message["id"],
    content: Array.isArray(content) ? content : [],
  };
}

function textOf(content: unknown[]): string[] {
  return content.flatMap((block) =>
    isObject(block) &&
    block["type"] === "text" &&
    typeof block["text"] === "string"
      ? [block["text"]]
      : [],
  );
}

export function asksOwner(transcript: string): boolean {
  const entries = transcript.split("\n").flatMap((line) => {
    const entry = assistantOf(line);
    return entry === undefined ? [] : [entry];
  });
  const last = entries.at(-1);
  if (last === undefined) {
    return false;
  }
  const text = entries
    .filter((entry) => entry.id === last.id)
    .flatMap((entry) => textOf(entry.content))
    .join("\n");
  return text.trimEnd().endsWith("?");
}
