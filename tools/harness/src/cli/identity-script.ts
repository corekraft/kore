import type {
  IdentityChange,
  IdentityCommand,
  IdentityComparer,
  IdentityContext,
} from "./identity-check.js";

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
    const args = [
      `--loader=${this.loader(path)}`,
      "--legal-comments=none",
      `--sourcefile=${path}`,
    ];
    const compile = (blob: string) =>
      this.run(
        this.esbuild,
        args,
        readBlob(blob),
        "esbuild is not installed; run npm ci --prefix tools/harness",
      );
    const beforeOutput = compile(before);
    const afterOutput = compile(after);
    return beforeOutput === afterOutput ? null : "esbuild output differs";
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
