import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const WRITER_ROLE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../.claude/agents/writer.md",
);

function frontmatterField(source: string, name: string): string | undefined {
  const frontmatter = /^---\n([\s\S]*?)\n---/.exec(source)?.[1] ?? "";
  return new RegExp(`^${name}: (.+)$`, "m").exec(frontmatter)?.[1]?.trim();
}

describe("the writer role definition", () => {
  it("launches each writer at effort high on claude-haiku-5-5", () => {
    const source = readFileSync(WRITER_ROLE, "utf8");

    expect(frontmatterField(source, "effort")).toBe("high");
    expect(frontmatterField(source, "model")).toBe("claude-haiku-5-5");
  });
});
