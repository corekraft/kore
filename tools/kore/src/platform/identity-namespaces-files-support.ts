import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";

async function hasFile(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

export async function readEnvironmentFolders(root: string): Promise<string[]> {
  const directory = join(root, "infra", "environments");
  const names: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (
      entry.isDirectory() &&
      (await hasFile(join(directory, entry.name, "environment.yaml")))
    ) {
      names.push(entry.name);
    }
  }
  return names.sort();
}

export function workingTreeGit(root: string): Runner {
  return {
    async run(command, args) {
      if (command !== "git") {
        throw new Error(
          `workingTreeGit answers only git, not ${command}. Pass a runner that answers ${command} in the test.`,
        );
      }
      if (args[0] === "ls-tree") {
        const directory = (args[args.length - 1] ?? "").replace(/\/$/, "");
        const entries = await readdir(join(root, directory)).catch(
          (error: NodeJS.ErrnoException) => {
            if (error.code === "ENOENT") {
              return [];
            }
            throw error;
          },
        );
        return {
          stdout: entries.map((entry) => `${directory}/${entry}`).join("\n"),
          stderr: "",
          code: 0,
        };
      }
      if (args[0] === "show") {
        const spec = args[1] ?? "";
        const file = spec.slice(spec.indexOf(":") + 1);
        return {
          stdout: await readFile(join(root, file), "utf8"),
          stderr: "",
          code: 0,
        };
      }
      throw new Error(
        `workingTreeGit has no answer for git ${args.join(" ")}. Add that answer to the stub before the test uses it.`,
      );
    },
  };
}
