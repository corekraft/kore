import { extname } from "node:path";
import {
  type IdentityChange,
  type IdentityCommand,
  type IdentityComparer,
  type IdentityContext,
  IdentityVerdictError,
} from "./identity-check.ts";

export class IdentityConfigComparer implements IdentityComparer {
  private readonly run: IdentityCommand;

  constructor(run: IdentityCommand) {
    this.run = run;
  }

  language(path: string): "yaml" | "json" | null {
    if (path.split("/").includes("templates")) {
      return null;
    }
    const extension = extname(path);
    if (extension === ".json") {
      return "json";
    }
    return extension === ".yaml" || extension === ".yml" ? "yaml" : null;
  }

  compare(
    { path, before, after }: IdentityChange,
    { readBlob }: IdentityContext,
  ): string | null {
    return this.parse(path, readBlob(before)) ===
      this.parse(path, readBlob(after))
      ? null
      : "parsed values differ";
  }

  private parse(path: string, input: string): string {
    if (extname(path) === ".json") {
      try {
        JSON.parse(input);
      } catch {
        throw new IdentityVerdictError("invalid JSON");
      }
    }
    return this.run(
      "yq",
      ["-o=json", "-I=0", "explode(.) | sort_keys(..)", "-"],
      input,
    );
  }
}
