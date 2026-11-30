import { describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import { MemoryFileSystem } from "../testing/index.js";
import {
  FACTORY_ROLES,
  FACTORY_ROLES_FLAG,
  definitionPath,
  factoryRolesOn,
} from "./role-source.js";

vi.mock("../flag/index.js");

/** A typed file system the unit only passes on to its mocked flag read. */
const fs = new MemoryFileSystem();

function overlayWith(features: Record<string, boolean>) {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features,
  });
}

describe("definitionPath: where a role's definition is read", () => {
  it("reads a live role from .claude/agents while the flag is off", () => {
    expect(definitionPath("writer", false)).toBe(".claude/agents/writer.md");
  });

  it("reads a factory role from .claude/factory while the flag is on", () => {
    expect(definitionPath("writer", true)).toBe(
      ".claude/factory/writer/agent.md",
    );
    expect(definitionPath("griller", true)).toBe(
      ".claude/factory/griller/agent.md",
    );
  });

  it("keeps a role the factory does not define in .claude/agents even with the flag on", () => {
    expect(definitionPath("judge", true)).toBe(".claude/agents/judge.md");
  });

  it("never reads the factory directory while the flag is off, even for a factory-only role", () => {
    expect(definitionPath("griller", false)).toBe(".claude/agents/griller.md");
  });
});

describe("FACTORY_ROLES: the eleven roles the factory defines", () => {
  it("names each role once", () => {
    expect([...FACTORY_ROLES].sort()).toEqual([
      "advisor",
      "answerer",
      "evidence-freshness",
      "goal-check",
      "griller",
      "orchestrator",
      "principles-review",
      "reader",
      "release-gate",
      "ticket-review",
      "writer",
    ]);
  });
});

describe("factoryRolesOn: the local overlay's factory-roles flag", () => {
  it("is on only when the local overlay sets the flag true", async () => {
    overlayWith({ [FACTORY_ROLES_FLAG]: true });
    await expect(factoryRolesOn(fs, "/repo")).resolves.toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
  });

  it("is off when the overlay sets it false or leaves it out", async () => {
    overlayWith({ [FACTORY_ROLES_FLAG]: false });
    await expect(factoryRolesOn(fs, "/repo")).resolves.toBe(false);
    overlayWith({});
    await expect(factoryRolesOn(fs, "/repo")).resolves.toBe(false);
  });

  it("is off when there is no local overlay, and reads none", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);
    vi.mocked(readOverlay).mockClear();
    await expect(factoryRolesOn(fs, "/repo")).resolves.toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("rethrows a local overlay it cannot read, so a malformed overlay fails loudly instead of falling back", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    const malformed = new Error("malformed");
    vi.mocked(readOverlay).mockRejectedValue(malformed);
    await expect(factoryRolesOn(fs, "/repo")).rejects.toBe(malformed);
  });

  it("rethrows a failure to list the environments", async () => {
    const unreadable = new Error("permission denied");
    vi.mocked(environments).mockRejectedValue(unreadable);
    await expect(factoryRolesOn(fs, "/repo")).rejects.toBe(unreadable);
  });
});
