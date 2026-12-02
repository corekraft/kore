import type {
  IdentityChange,
  IdentityCommand,
  IdentityComparer,
  IdentityContext,
} from "./identity-check.js";

const roots = {
  kotlin: "source_file",
  bash: "program",
  hcl: "config_file",
} as const;
type TreeLanguage = keyof typeof roots;
type Language =
  | TreeLanguage
  | "rego"
  | "dockerfile"
  | "conf"
  | "ignore"
  | "jinja"
  | "template";

const commentKinds = new Set(["comment", "line_comment", "multiline_comment"]);
const literalKinds = new Set([
  "string",
  "string_literal",
  "raw_string",
  "ansi_c_string",
  "translated_string",
  "heredoc_body",
  "heredoc_template",
  "quoted_template",
  "regex",
]);
const nodeLine = /^( *)(.+) \((\d+),(\d+)\)-\((\d+),(\d+)\)$/;
const astGrepNoMatch = 1;
const astGrepInvalidPattern = 8;

export class IdentityOtherComparer implements IdentityComparer {
  private readonly run: IdentityCommand;

  constructor(run: IdentityCommand) {
    this.run = run;
  }

  language(path: string): Language | null {
    const name = path.split("/").at(-1) ?? "";
    if (/\.kts?$/.test(name)) {
      return "kotlin";
    }
    if (
      name.endsWith(".sh") ||
      (!name.includes(".") &&
        /^(tools\/kore\/\.husky\/[^/]+|infra\/hosts\/vps\/(?:.+\/)?files\/[^/]+)$/.test(
          path,
        ))
    ) {
      return "bash";
    }
    if (/\.(?:tf|hcl)$/.test(name)) {
      return "hcl";
    }
    if (name.endsWith(".rego")) {
      return "rego";
    }
    if (name.startsWith("Dockerfile") && !name.endsWith(".dockerignore")) {
      return "dockerfile";
    }
    if (name.endsWith(".conf")) {
      return "conf";
    }
    if (
      /^\.(?:gitignore|prettierignore|dockerignore|helmignore|trufflehog-exclude.*)$/.test(
        name,
      ) ||
      name.endsWith(".dockerignore")
    ) {
      return "ignore";
    }
    if (name.endsWith(".j2")) {
      return "jinja";
    }
    if (
      /\.(?:tpl|gotmpl)$/.test(name) &&
      !path.split("/").includes("templates")
    ) {
      return "template";
    }
    return null;
  }

  compare(
    { path, before, after }: IdentityChange,
    { readBlob }: IdentityContext,
  ): string | null {
    const left = readBlob(before);
    const right = readBlob(after);
    const language = this.language(path);
    switch (language) {
      case "kotlin":
      case "bash":
      case "hcl":
        if (
          language === "bash" &&
          !path.endsWith(".sh") &&
          !/^#![ \t]*(?:(?:\S*\/)?env[ \t]+(?:-S[ \t]+)?)?(?:\S*\/)?(?:sh|bash|dash|ash|ksh|zsh)(?:[ \t\r\n]|$)/.test(
            left,
          )
        ) {
          throw Object.assign(
            new Error("extensionless file has no shell shebang"),
            { verdict: true },
          );
        }
        return this.tree(language, left) === this.tree(language, right)
          ? null
          : "syntax trees differ";
      case "rego": {
        const args = ["parse", "--format", "json", "--json-include=-comments"];
        if (path.startsWith("infra/charts/image-policy/policies/")) {
          args.push("--v0-compatible");
        }
        const pipe = [
          "-o",
          "pipefail",
          "-c",
          'cat | opa "$@"',
          "opa",
          ...args,
          "/dev/stdin",
        ];
        return this.run("bash", pipe, left) === this.run("bash", pipe, right)
          ? null
          : "parsed Rego differs";
      }
      case null:
        throw new Error("no identity comparer for this path");
      default:
        return this.text(language, left) === this.text(language, right)
          ? null
          : "text outside comments differs";
    }
  }

  private dumpTree(language: TreeLanguage, source: string): string[] {
    const output = this.run(
      "ast-grep",
      [
        "run",
        "--lang",
        language,
        `--pattern=${source}`,
        "--debug-query=cst",
        "--stdin",
      ],
      "",
      {
        output: "stderr",
        acceptExitCodes: [astGrepNoMatch, astGrepInvalidPattern],
      },
    );
    const [header, ...lines] = output.split("\n\n", 1)[0]?.split("\n") ?? [];
    if (
      header !== "Debug CST:" ||
      !lines[0]?.startsWith(`${roots[language]} `)
    ) {
      throw new Error(`ast-grep did not return a ${language} syntax tree`);
    }
    return lines;
  }

  private tree(language: TreeLanguage, source: string): string {
    const bytes = Buffer.from(source);
    const nodes = this.parseNodes(
      language,
      this.dumpTree(language, source),
      bytes,
    );
    let cursor = 0;
    const tree: (string | [number, string, string | null])[] = [];
    for (const [i, node] of nodes.entries()) {
      const { indent, kind, label, start, end } = node;
      const leaf = (nodes[i + 1]?.indent ?? 0) <= indent;
      const ignored =
        commentKinds.has(kind) &&
        !(language === "bash" && start === 0 && source.startsWith("#!"));
      const literal = literalKinds.has(kind);
      if (leaf || literal) {
        const gap = bytes.toString("utf8", cursor, start);
        if (/[^ \t\r\n]/.test(gap)) {
          tree.push(gap);
        }
        cursor = Math.max(cursor, end);
      }
      if (!ignored) {
        const content =
          i !== 0 && (leaf || literal)
            ? bytes.toString("utf8", start, end)
            : null;
        tree.push([indent, label, content]);
      }
    }
    const tail = bytes.toString("utf8", cursor);
    if (/[^ \t\r\n]/.test(tail)) {
      tree.push(tail);
    }
    return JSON.stringify(tree);
  }

  private parseNodes(language: TreeLanguage, lines: string[], bytes: Buffer) {
    const lineStarts = [0];
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 10) {
        lineStarts.push(i + 1);
      }
    }
    const offset = (row: string, col: string) => {
      const line = lineStarts[Number(row)];
      const end = lineStarts[Number(row) + 1] ?? bytes.length + 1;
      const result = Number(line) + Number(col);
      if (line === undefined || result >= end) {
        throw new Error("invalid ast-grep byte coordinates");
      }
      return result;
    };
    return lines.filter(Boolean).map((line) => {
      const match = nodeLine.exec(line);
      if (!match) {
        throw new Error("unrecognized ast-grep syntax node");
      }
      const [
        ,
        indent = "",
        label = "",
        row = "",
        col = "",
        endRow = "",
        endCol = "",
      ] = match;
      const kind = label.replace(/^\w+: /, "");
      if (/^(?:ERROR|MISSING)(?: |$)/.test(kind)) {
        throw Object.assign(
          new Error(`ast-grep could not parse ${language} source`),
          { verdict: true },
        );
      }
      return {
        indent: indent.length,
        kind,
        label,
        start: offset(row, col),
        end: offset(endRow, endCol),
      };
    });
  }

  private text(language: Language, source: string): string {
    let blockIndent: number | undefined;
    let dockerPreamble = true;
    let dockerHeredoc = false;
    const activeDockerDirectives: string[] = [];
    const jinjaRaw = /\{%[-+]?\s*raw\b/.test(source);
    const stripped = source
      .split(/(?<=\n)/)
      .filter((line) => {
        const text = line.trim();
        if (language === "jinja") {
          return (
            jinjaRaw || !/^\{#(?![-+])(?:(?!#\}).)*?(?<![-+])#\}$/.test(text)
          );
        }
        if (language === "ignore") {
          return !line.startsWith("#");
        }
        if (language === "dockerfile") {
          if (dockerHeredoc) {
            return true;
          }
          if (/^#[ \t]*(?:syntax|escape|check)[ \t]*=/i.test(text)) {
            if (dockerPreamble) {
              activeDockerDirectives.push(text);
            }
            return true;
          }
          dockerPreamble = false;
          dockerHeredoc = !text.startsWith("#") && text.includes("<<");
        }
        if (language === "template") {
          const indent = line.length - line.trimStart().length;
          if (
            blockIndent !== undefined &&
            (text === "" || indent > blockIndent)
          ) {
            return true;
          }
          blockIndent =
            /(?:^|[ :-])[|>][+-]?[1-9]?[+-]?(?:[ \t]+#.*)?$/.test(text) &&
            !text.startsWith("#")
              ? indent
              : undefined;
          if (/^\{\{-?\s*\/\*(?:(?!\*\/).)*\*\/\s*-?\}\}$/.test(text)) {
            return false;
          }
        }
        return !text.startsWith("#");
      })
      .join("");
    return JSON.stringify([activeDockerDirectives, stripped]);
  }
}
