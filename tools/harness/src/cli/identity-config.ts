import { extname } from "node:path";
import type {
  IdentityChange,
  IdentityCommand,
  IdentityComparer,
  IdentityContext,
} from "./identity-check.js";

export class IdentityConfigComparer implements IdentityComparer {
  private readonly run: IdentityCommand;

  constructor(run: IdentityCommand) {
    this.run = run;
  }

  matches(path: string): boolean {
    return (
      !path.split("/").includes("templates") &&
      [".yaml", ".yml", ".json"].includes(extname(path))
    );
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
        throw new Error("invalid JSON");
      }
    }
    return this.run(
      "yq",
      ["-o=json", "-I=0", "explode(.) | sort_keys(..)", "-"],
      input,
    );
  }
}
