import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, FileSystem } from "../runtime/index.js";
import {
  parseDefinition,
  readTier,
  resolveTier,
  undefinedRoleError,
} from "./agent-definition.js";
import { definitionPath, factoryRolesOn } from "./role-source.js";

vi.mock("node:path");
vi.mock("./role-source.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./role-source.js")>()),
  definitionPath: vi.fn(),
  factoryRolesOn: vi.fn(),
}));

beforeEach(() => {
  // The flag is off and every role reads .claude/agents unless a test says otherwise.
  vi.mocked(factoryRolesOn).mockResolvedValue(false);
  vi.mocked(definitionPath).mockImplementation(
    (role) => `.claude/agents/${role}.md`,
  );
});

const WRITER = "/repo/.claude/agents/writer.md";
const DEFINITION = [
  "---",
  "name: writer",
  "model: claude-opus-5-5",
  "effort: high",
  "tools: Read, Edit ,Bash",
  "---",
  "You write code.",
].join("\n");

const missing = () =>
  Promise.reject(Object.assign(new Error("no such file"), { code: "ENOENT" }));

/** Deps for the definition reads: a repository at /repo, and a file system whose readFile answers `read`. */
function depsReading(
  read: (path: string) => Promise<string>,
  files: string[] = [],
) {
  const readdir = vi.fn<FileSystem["readdir"]>(() => Promise.resolve(files));
  const readFile = vi.fn<FileSystem["readFile"]>(read);
  const root = vi.fn<CliDeps["root"]>(() => Promise.resolve("/repo"));
  // Only what the definition reads; the rest of CliDeps is never read.
  const deps = {
    fs: { readFile, readdir } as Pick<
      FileSystem,
      "readFile" | "readdir"
    > as FileSystem,
    root,
  } as unknown as CliDeps;
  return { deps, readFile, readdir, root };
}

describe("parseDefinition reads the launch settings from the frontmatter", () => {
  it("reads model, effort and tools, splitting and trimming the tool list", () => {
    expect(parseDefinition(DEFINITION)).toEqual({
      model: "claude-opus-5-5",
      effort: "high",
      tools: ["Read", "Edit", "Bash"],
    });
  });

  it("strips one matching pair of quotes around a value", () => {
    const quoted = "---\nmodel: \"claude-sonnet-5-5\"\neffort: 'low'\n---";
    expect(parseDefinition(quoted)).toEqual({
      model: "claude-sonnet-5-5",
      effort: "low",
    });
  });

  it("omits a setting the frontmatter leaves empty or does not declare", () => {
    expect(parseDefinition("---\nmodel:\neffort: high\n---\n")).toEqual({
      effort: "high",
    });
  });

  it("reads only the frontmatter block, never the body", () => {
    expect(
      parseDefinition("---\neffort: high\n---\nmodel: claude-opus-5-5"),
    ).toEqual({ effort: "high" });
  });

  it("reads nothing from a file with no frontmatter, and never throws", () => {
    expect(parseDefinition("model: claude-opus-5-5\n")).toEqual({});
    expect(parseDefinition("")).toEqual({});
  });
});

describe("readTier reads a role's definition from the agents directory", () => {
  it("reads .claude/agents/<role>.md under the repository root", async () => {
    vi.mocked(join).mockImplementation((...parts) => parts.join("/"));
    const { deps, readFile } = depsReading(() => Promise.resolve(DEFINITION));
    expect(await readTier(deps, "writer")).toEqual({
      model: "claude-opus-5-5",
      effort: "high",
      tools: ["Read", "Edit", "Bash"],
    });
    expect(join).toHaveBeenCalledWith("/repo", ".claude/agents/writer.md");
    expect(readFile).toHaveBeenCalledWith(WRITER);
  });

  it("reads the path the flag picks: the factory definition while factory-roles is on", async () => {
    vi.mocked(join).mockImplementation((...parts) => parts.join("/"));
    vi.mocked(factoryRolesOn).mockResolvedValue(true);
    vi.mocked(definitionPath).mockReturnValue(
      ".claude/factory/writer/agent.md",
    );
    const { deps, readFile } = depsReading(() => Promise.resolve(DEFINITION));
    await readTier(deps, "writer");
    expect(factoryRolesOn).toHaveBeenCalledWith(deps.fs, "/repo");
    expect(definitionPath).toHaveBeenCalledWith("writer", true);
    expect(readFile).toHaveBeenCalledWith(
      "/repo/.claude/factory/writer/agent.md",
    );
  });

  it.each(["../secrets", "Writer", "writer/x", "writer.md", ""])(
    "reads no file and returns nothing for the role %j, which could point outside the agents directory",
    async (role) => {
      const { deps, readFile } = depsReading(() => Promise.resolve(DEFINITION));
      expect(await readTier(deps, role)).toEqual({});
      expect(readFile).not.toHaveBeenCalled();
    },
  );

  it("returns nothing when the role has no definition file", async () => {
    const { deps } = depsReading(missing);
    expect(await readTier(deps, "writer")).toEqual({});
  });

  it("rethrows a read failure that is not a missing file", async () => {
    const denied = Object.assign(new Error("permission denied"), {
      code: "EACCES",
    });
    const { deps } = depsReading(() => Promise.reject(denied));
    await expect(readTier(deps, "writer")).rejects.toBe(denied);
  });
});

describe("resolveTier picks the model and effort to launch at", () => {
  it("uses the definition's model and effort when no flag is given", async () => {
    const { deps } = depsReading(() => Promise.resolve(DEFINITION));
    expect(await resolveTier(deps, "writer", {})).toEqual({
      model: "claude-opus-5-5",
      effort: "high",
    });
  });

  it("lets an explicit flag win over the definition, one setting at a time", async () => {
    const { deps } = depsReading(() => Promise.resolve(DEFINITION));
    expect(
      await resolveTier(deps, "writer", { model: "claude-haiku-5-5" }),
    ).toEqual({ model: "claude-haiku-5-5", effort: "high" });
  });

  it("launches from the flags alone when the role has no definition", async () => {
    const { deps } = depsReading(missing);
    expect(
      await resolveTier(deps, "writer", {
        model: "claude-sonnet-5-5",
        effort: "low",
      }),
    ).toEqual({ model: "claude-sonnet-5-5", effort: "low" });
  });

  it("names the missing model and the file to fix when neither flag nor definition gives one", async () => {
    const { deps } = depsReading(missing);
    expect(await resolveTier(deps, "writer", {})).toEqual({
      error:
        "Missing --model, and .claude/agents/writer.md does not declare it. Pass --model or add `model:` to that definition's frontmatter.",
    });
  });

  it("names the factory definition as the file to fix while it is the one read", async () => {
    vi.mocked(definitionPath).mockReturnValue(
      ".claude/factory/griller/agent.md",
    );
    const { deps } = depsReading(missing);
    expect(await resolveTier(deps, "griller", {})).toEqual({
      error:
        "Missing --model, and .claude/factory/griller/agent.md does not declare it. Pass --model or add `model:` to that definition's frontmatter.",
    });
  });

  it("names the missing effort when only the model is declared", async () => {
    const { deps } = depsReading(() =>
      Promise.resolve("---\nmodel: claude-opus-5-5\n---"),
    );
    expect(await resolveTier(deps, "writer", {})).toEqual({
      error:
        "Missing --effort, and .claude/agents/writer.md does not declare it. Pass --effort or add `effort:` to that definition's frontmatter.",
    });
  });
});

describe("undefinedRoleError refuses a role with no agent definition", () => {
  const files = ["writer.md", "reader.md", "README.txt", "judge.md"];

  it("names the defined roles, sorted, when the role has no definition", async () => {
    const { deps } = depsReading(missing, files);
    expect(await undefinedRoleError(deps, "verifier")).toBe(
      "Role verifier has no agent definition, so no session starts. The defined roles are judge, reader, writer; brief a verifier or fixer as a reader or a writer.",
    );
  });

  it("accepts a role that has a definition", async () => {
    const { deps } = depsReading(missing, files);
    expect(await undefinedRoleError(deps, "reader")).toBeUndefined();
  });

  it("refuses a factory role while factory-roles is off, naming the flag that starts it", async () => {
    const { deps } = depsReading(missing, files);
    expect(await undefinedRoleError(deps, "griller")).toBe(
      "Role griller is a factory role, defined under .claude/factory and started only while the factory-roles flag is on in the local overlay, so no session starts. The defined roles are judge, reader, writer.",
    );
  });

  it("accepts every factory role while factory-roles is on, though .claude/agents lacks it", async () => {
    vi.mocked(factoryRolesOn).mockResolvedValue(true);
    const { deps } = depsReading(missing, files);
    expect(await undefinedRoleError(deps, "griller")).toBeUndefined();
    expect(await undefinedRoleError(deps, "release-gate")).toBeUndefined();
  });

  it("names the factory roles among the defined roles while factory-roles is on", async () => {
    vi.mocked(factoryRolesOn).mockResolvedValue(true);
    const { deps } = depsReading(missing, files);
    expect(await undefinedRoleError(deps, "verifier")).toBe(
      "Role verifier has no agent definition, so no session starts. The defined roles are advisor, answerer, evidence-freshness, goal-check, griller, judge, orchestrator, principles-review, reader, release-gate, ticket-review, writer; brief a verifier or fixer as a reader or a writer.",
    );
  });

  it("reads the agents directory under the repository root", async () => {
    const { deps, readdir } = depsReading(missing, files);
    vi.mocked(join).mockReturnValue("/repo/.claude/agents");
    await undefinedRoleError(deps, "reader");
    expect(readdir).toHaveBeenCalledWith("/repo/.claude/agents");
  });
});
