import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { staticRefusals, type Checkout, type ChecksContext } from "./checks.js";

type Result = { code: number; stdout: string; stderr: string };

const AT: Checkout = { root: "/checkout", head: "abc123" };

const WORKFLOW = readFileSync(
  fileURLToPath(
    new URL("../../../../.github/workflows/check.yml", import.meta.url),
  ),
  "utf8",
);

function job(name: string): string {
  const lines = WORKFLOW.split(`\n  ${name}:\n`)[1];
  if (lines === undefined) {
    throw new Error(`check.yml names no ${name} job`);
  }
  const block = [lines.split("\n")[0]];
  for (const line of lines.split("\n").slice(1)) {
    if (/^  [a-z][a-z0-9-]*:$/.test(line)) {
      break;
    }
    block.push(line);
  }
  return block.join("\n");
}

interface DocsRule {
  patterns: RegExp[];
  docsOnly: boolean;
}

function glob(pattern: string): RegExp {
  const source = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${source}$`);
}

function docsRulesOf(changes: string): DocsRule[] {
  const block = changes.match(/case "\$path" in([\s\S]*?)\n\s*esac/)?.[1];
  if (block === undefined) {
    throw new Error("check.yml has no docs-only case block");
  }
  return block
    .trim()
    .split("\n")
    .map((line) => {
      const match = line.match(/^\s*(.+)\)\s*(.*)$/);
      const patterns = match?.[1];
      const action = match?.[2];
      if (patterns === undefined || action === undefined) {
        throw new Error(`check.yml has an unknown docs-only line: ${line}`);
      }
      return {
        patterns: patterns.split("|").map(glob),
        docsOnly: !action.includes("docs_only=false"),
      };
    });
}

function docsOnly(
  rules: readonly DocsRule[],
  files: readonly string[],
): boolean {
  if (files.length === 0) {
    return false;
  }
  return files.every((file) => {
    const rule = rules.find((candidate) =>
      candidate.patterns.some((pattern) => pattern.test(file)),
    );
    if (rule === undefined) {
      throw new Error(`check.yml has no docs-only rule for ${file}`);
    }
    return rule.docsOnly;
  });
}

function flagPatternsOf(changes: string): Map<string, RegExp> {
  const patterns = new Map<string, RegExp>();
  for (const match of changes.matchAll(
    /^          (\w+)=false\n          if grep -qE '([^']*)' <<<"\$changed"; then\n            \1=true\n          fi/gm,
  )) {
    const flag = match[1];
    const pattern = match[2];
    if (flag === undefined || pattern === undefined) {
      throw new Error("check.yml has an unknown change filter line");
    }
    patterns.set(flag, new RegExp(pattern));
  }
  return patterns;
}

function staticStepsOf(
  staticChecks: string,
): { flag: string; command: string }[] {
  return [
    ...staticChecks.matchAll(
      /- name: [^\n]+\n\s+if: needs\.changes\.outputs\.(\w+) == 'true'\n\s+run: ([^\n]+)/g,
    ),
  ].map((match) => {
    const flag = match[1];
    const command = match[2];
    if (flag === undefined || command === undefined) {
      throw new Error("check.yml has an unknown static step");
    }
    return { flag, command: command.trim() };
  });
}

function contextWith(): {
  context: ChecksContext;
  commands: () => string[];
} {
  const commands: string[] = [];
  const run = vi.fn(
    async (command: string, args: readonly string[]): Promise<Result> => {
      commands.push([command, ...args].join(" "));
      return { code: 0, stdout: "", stderr: "" };
    },
  );
  const context = {
    options: {},
    deps: { runner: { run } },
  } as unknown as ChecksContext;
  return { context, commands: () => commands };
}

const CASES: readonly string[][] = [
  [],
  ["tools/kore/src/cli/example.ts"],
  ["tools/kore/package.json"],
  ["tools/harness/src/cli/example.ts"],
  ["tools/harness/tests/fixture.ts"],
  ["tools/other/src/example.ts"],
  [".mise.toml"],
  [".github/workflows/check.yml"],
  [".github/workflows/other.yml"],
  ["skills/example/SKILL.md"],
  [".claude/rules/example.md"],
  [".codex/agents/example.md"],
  ["infra/policies/opa/example.rego"],
  ["infra/charts/image-policy/values.yaml"],
  ["infra/charts/service-observability/values.yaml"],
  ["infra/observability/config/rules.yaml"],
  ["infra/tofu/stacks/example/main.tf"],
  ["docs/guide.md"],
  ["docs/AGENTS.md"],
  ["README.md"],
  ["AGENTS.md"],
  ["tools/notes.md"],
  ["apps/notes.md"],
  ["infra/notes.md"],
  ["skills/notes.md"],
  [".claude/notes.md"],
  [".github/notes.md"],
  ["docs/guide.md", "README.md"],
  ["docs/guide.md", "tools/kore/src/cli/example.ts"],
  ["README.md", "apps/notes.md"],
];

describe("the check workflow runs the knowledge base check on every pull request", () => {
  const knowledgeBase = job("knowledge-base");

  it("has no if condition and no path filter", () => {
    expect(knowledgeBase).not.toMatch(/^\s+if:/m);
    expect(knowledgeBase).not.toMatch(/^\s+needs:/m);
    expect(knowledgeBase).not.toMatch(/^\s+paths:/m);
  });

  it("runs the quick check command with --strict", () => {
    expect(knowledgeBase).toContain("mise run kb-check -- --strict");
  });
});

describe("static refusals match the check.yml static steps and their path sets", () => {
  const changes = job("changes");
  const patterns = flagPatternsOf(changes);
  const docsFlags = new Set(
    [
      ...changes.matchAll(
        /^          if \[ "\$docs_only" = true \]; then\n            (\w+)=true\n          fi/gm,
      ),
    ].flatMap((match) => (match[1] === undefined ? [] : [match[1]])),
  );
  const rules = docsRulesOf(changes);
  const steps = staticStepsOf(job("static-checks"));

  function expectedCommands(files: readonly string[]): string[] {
    const active = new Set<string>();
    for (const step of steps) {
      const pattern = patterns.get(step.flag);
      if (pattern === undefined) {
        throw new Error(`check.yml has no filter for ${step.flag}`);
      }
      if (
        files.some((file) => pattern.test(file)) ||
        (docsFlags.has(step.flag) && docsOnly(rules, files))
      ) {
        active.add(step.flag);
      }
    }
    return steps
      .filter((step) => active.has(step.flag))
      .map((step) => step.command);
  }

  it.each(CASES.map((files) => ({ files })))(
    "runs the check.yml static steps for $files",
    async ({ files }) => {
      const { context, commands } = contextWith();
      await staticRefusals(context, AT, files);
      expect(commands()).toEqual(expectedCommands(files));
    },
  );
});
