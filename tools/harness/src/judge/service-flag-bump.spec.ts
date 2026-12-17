import { describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import { serviceFlagBumpCheck } from "./service-flag-bump.js";

const REPO = "corekraft/kore";
const HEAD = "head0000";
const COMMIT = "a".repeat(40);
const RELEASE = "infra/environments/prod/services/undercurrent.release.json";
const STATE = "infra/environments/prod/flags/undercurrent.json";
const APP_REPO = "corekraft/undercurrent";

function endpoint(repo: string, path: string, sha: string): string {
  return `repos/${repo}/contents/${path}?ref=${sha}`;
}

function filesApi(files: Record<string, string>) {
  return vi.fn(async (args: readonly string[]) => {
    const found = args.find((arg) => arg.startsWith("repos/")) ?? "";
    const text = files[found];
    if (text === undefined) {
      throw new Error("gh: Not Found (HTTP 404)");
    }
    return text;
  });
}

function releaseText(commit: string = COMMIT): string {
  return JSON.stringify({ spec: { commit } });
}

function flagsText(flags: unknown[]): string {
  return JSON.stringify({ flags });
}

function stateText(flags: Record<string, boolean>): string {
  return JSON.stringify({ flags });
}

function bump(files: Record<string, string>, path: string = RELEASE) {
  const api = filesApi(files);
  const read = { api, repo: REPO, headSha: HEAD };
  return { api, result: serviceFlagBumpCheck(read, path) };
}

const RELEASE_AT_HEAD = endpoint(REPO, RELEASE, HEAD);
const STATE_AT_HEAD = endpoint(REPO, STATE, HEAD);
const FLAGS_AT_COMMIT = endpoint(APP_REPO, "flags.yaml", COMMIT);

describe("serviceFlagBumpCheck refuses a bump that keeps a service flag key in the state file", () => {
  it("refuses a bump whose service flag keeps its key in the state file, and names the key and the state file", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: releaseText(),
      [FLAGS_AT_COMMIT]: flagsText([{ name: "checkout", source: "service" }]),
      [STATE_AT_HEAD]: stateText({ checkout: true }),
    });

    const refusal = await result;

    expect(refusal).toContain("checkout");
    expect(refusal).toContain(STATE);
  });

  it("passes a bump that removes the key from the state file", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: releaseText(),
      [FLAGS_AT_COMMIT]: flagsText([{ name: "checkout", source: "service" }]),
      [STATE_AT_HEAD]: stateText({}),
    });

    await expect(result).resolves.toBeUndefined();
  });

  it("passes a delivery revert that brings the key back, because the old commit names it as a file flag", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: releaseText(),
      [FLAGS_AT_COMMIT]: flagsText([{ name: "checkout", source: "file" }]),
      [STATE_AT_HEAD]: stateText({ checkout: true }),
    });

    await expect(result).resolves.toBeUndefined();
  });

  it("passes a bump whose state file does not exist, because no keys are declared", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: releaseText(),
      [FLAGS_AT_COMMIT]: flagsText([{ name: "checkout", source: "service" }]),
    });

    await expect(result).resolves.toBeUndefined();
  });

  it("throws a FlagError that names the state file when the state file is not JSON", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: releaseText(),
      [FLAGS_AT_COMMIT]: flagsText([{ name: "checkout", source: "service" }]),
      [STATE_AT_HEAD]: "flags: {checkout: true",
    });

    await expect(result).rejects.toThrow(FlagError);
    await expect(result).rejects.toThrow(STATE);
  });

  it("throws a FlagError when the state file has no flags object", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: releaseText(),
      [FLAGS_AT_COMMIT]: flagsText([{ name: "checkout", source: "service" }]),
      [STATE_AT_HEAD]: JSON.stringify({ checkout: true }),
    });

    await expect(result).rejects.toThrow(FlagError);
  });
});

describe("serviceFlagBumpCheck reads each entry of the app flags.yaml as a file flag unless it names a service", () => {
  it("maps an entry that has only a name to file, and does not throw", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: releaseText(),
      [FLAGS_AT_COMMIT]: flagsText([{ name: "checkout" }]),
      [STATE_AT_HEAD]: stateText({ checkout: true }),
    });

    await expect(result).resolves.toBeUndefined();
  });

  it("throws a FlagError when flags.yaml is not JSON", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: releaseText(),
      [FLAGS_AT_COMMIT]: "flags: [checkout",
    });

    await expect(result).rejects.toThrow(FlagError);
  });
});

describe("serviceFlagBumpCheck passes a path that is not a bump of an app release", () => {
  it("passes a path that is not a release file, without reading anything", async () => {
    const { api, result } = bump(
      {},
      "infra/environments/prod/flags/undercurrent.json",
    );

    await expect(result).resolves.toBeUndefined();
    expect(api).not.toHaveBeenCalled();
  });

  it("passes a release file that was deleted at the head", async () => {
    const { result } = bump({
      [STATE_AT_HEAD]: stateText({ checkout: true }),
    });

    await expect(result).resolves.toBeUndefined();
  });
});

describe("serviceFlagBumpCheck names what it could not read in a release or an app repo", () => {
  it("throws a FlagError that names the release file when it has no spec.commit", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: JSON.stringify({ spec: {} }),
    });

    await expect(result).rejects.toThrow(FlagError);
    await expect(result).rejects.toThrow(RELEASE);
  });

  it("throws a FlagError that names the release file when it is not JSON", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: "spec: {commit: nope",
    });

    await expect(result).rejects.toThrow(FlagError);
    await expect(result).rejects.toThrow(RELEASE);
  });

  it("throws a FlagError that names the app repo and the commit when flags.yaml is missing there", async () => {
    const { result } = bump({
      [RELEASE_AT_HEAD]: releaseText(),
    });

    await expect(result).rejects.toThrow(FlagError);
    await expect(result).rejects.toThrow(APP_REPO);
    await expect(result).rejects.toThrow(COMMIT);
  });
});
