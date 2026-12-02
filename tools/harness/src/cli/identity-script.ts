import { parsers } from "prettier/plugins/babel";
import type {
  IdentityChange,
  IdentityCommand,
  IdentityComparer,
  IdentityContext,
} from "./identity-check.js";

const babel = parsers.babel;
const parserOptions = {} as Parameters<typeof babel.parse>[1];
const esbuildAnnotation = /^@__(?:PURE|NO_SIDE_EFFECTS|KEY)__$/u;
type EmittedComment = Readonly<{ start: number; end: number; value: string }>;

function emittedAnnotations(output: string): string {
  const { comments } = babel.parse(output, parserOptions) as {
    comments: EmittedComment[];
  };
  const annotations: [number, string][] = [];
  let previousEnd = 0;
  let codeWidth = 0;
  for (const { start, end, value } of comments) {
    codeWidth += output.slice(previousEnd, start).replace(/\s/gu, "").length;
    previousEnd = end;
    const name = value.trim();
    if (esbuildAnnotation.test(name)) {
      annotations.push([codeWidth, name]);
    }
  }
  return JSON.stringify(annotations);
}

export class IdentityScriptComparer implements IdentityComparer {
  private readonly run: IdentityCommand;
  private readonly esbuild: string;

  constructor(run: IdentityCommand, esbuild: string) {
    this.run = run;
    this.esbuild = esbuild;
  }

  language(path: string): string | null {
    switch (this.loader(path)) {
      case "ts":
      case "tsx":
        return "typescript";
      case "js":
        return "javascript";
      default:
        return null;
    }
  }

  compare(
    { path, before, after }: IdentityChange,
    { readBlob }: IdentityContext,
  ): string | null {
    const compile = (blob: string, ...flags: string[]) =>
      this.run(
        this.esbuild,
        [
          `--loader=${this.loader(path)}`,
          "--legal-comments=none",
          `--sourcefile=${path}`,
          ...flags,
        ],
        blob,
        "esbuild is not installed; run npm ci --prefix tools/harness",
      );
    const beforeSource = readBlob(before);
    const afterSource = readBlob(after);
    const beforeOutput = compile(beforeSource);
    const afterOutput = compile(afterSource);
    if (beforeOutput === afterOutput) {
      return null;
    }
    if (
      emittedAnnotations(beforeOutput) === emittedAnnotations(afterOutput) &&
      compile(beforeSource, "--minify-whitespace") ===
        compile(afterSource, "--minify-whitespace")
    ) {
      return null;
    }
    return "esbuild output differs";
  }

  private loader(path: string): "ts" | "tsx" | "js" | null {
    switch (path.slice(path.lastIndexOf("."))) {
      case ".ts":
      case ".mts":
      case ".cts":
        return "ts";
      case ".tsx":
        return "tsx";
      case ".js":
      case ".mjs":
      case ".cjs":
        return "js";
      default:
        return null;
    }
  }
}
