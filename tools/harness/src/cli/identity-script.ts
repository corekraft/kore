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

function emittedComments(output: string): EmittedComment[] {
  return (babel.parse(output, parserOptions) as { comments: EmittedComment[] })
    .comments;
}

function withoutOrdinaryComments(output: string): string {
  let source = "";
  let cursor = 0;
  for (const { start, end, value } of emittedComments(output)) {
    if (!esbuildAnnotation.test(value.trim())) {
      source +=
        output.slice(cursor, start) +
        output.slice(start, end).replace(/[^\r\n\u2028\u2029]/gu, " ");
      cursor = end;
    }
  }
  return source + output.slice(cursor);
}

function annotationPositions(output: string): string {
  const annotations: [number, string][] = [];
  let cursor = 0;
  let codeWidth = 0;
  for (const { start, end, value } of emittedComments(output)) {
    codeWidth += output.slice(cursor, start).replace(/\s/gu, "").length;
    cursor = end;
    if (esbuildAnnotation.test(value.trim())) {
      annotations.push([codeWidth, value.trim()]);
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
    const loader = this.loader(path);
    const compile = (
      source: string,
      inputLoader: typeof loader,
      ...flags: string[]
    ) =>
      this.run(
        this.esbuild,
        [
          `--loader=${inputLoader}`,
          "--legal-comments=none",
          `--sourcefile=${path}`,
          ...flags,
        ],
        source,
        "esbuild is not installed; run npm ci --prefix tools/harness",
      );
    const beforeSource = readBlob(before);
    const afterSource = readBlob(after);
    const beforeOutput = compile(beforeSource, loader);
    const afterOutput = compile(afterSource, loader);
    if (beforeOutput === afterOutput) {
      return null;
    }
    const compact = (source: string) =>
      compile(source, loader, "--minify-whitespace");
    if (compact(beforeSource) !== compact(afterSource)) {
      return "esbuild output differs";
    }
    if (
      annotationPositions(beforeOutput) === annotationPositions(afterOutput)
    ) {
      return null;
    }
    const reprint = (output: string) =>
      compile(withoutOrdinaryComments(output), "js");
    return annotationPositions(reprint(beforeOutput)) ===
      annotationPositions(reprint(afterOutput))
      ? null
      : "esbuild output differs";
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
