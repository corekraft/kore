import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SECRET_OUTPUT_FLAG,
  SECRET_PATH,
  SECRET_SAFE,
  keychainBlock,
  loadSopsPatterns,
  namesSecretPath,
  readsKoreKeychain,
  secretBlock,
  secretNarrowOn,
  sopsBlock,
} from "./guard-secrets.js";
import { localFlagOn } from "./guard-local-flag.js";
import { block, type GuardContext, type Hit } from "./guard-verdict.js";

vi.mock("./guard-local-flag.js", () => ({ localFlagOn: vi.fn() }));

describe("secretNarrowOn", () => {
  it("reads the secret-output-check flag from the local overlay, so it is off unless the overlay turns it on", async () => {
    const fs = { readFile: vi.fn() } as never;
    vi.mocked(localFlagOn).mockResolvedValueOnce(false);
    expect(await secretNarrowOn(fs, "/repo")).toBe(false);
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    expect(await secretNarrowOn(fs, "/repo")).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(fs, "/repo", SECRET_OUTPUT_FLAG);
    expect(SECRET_OUTPUT_FLAG).toBe("secret-output-check");
  });
});

vi.mock("./guard-verdict.js", () => ({ block: vi.fn() }));

const ctxFiles = (files: Record<string, string>): GuardContext => ({
  root: "/repo",
  readFile: (path) =>
    files[path] === undefined
      ? Promise.reject(Object.assign(new Error("ENOENT"), { code: "ENOENT" }))
      : Promise.resolve(files[path]),
  cwd: "/repo",
  home: "/home/test",
  globMatches: () => Promise.resolve(false),
  modeOf: () => "enforce",
  denyRules: [],
});

beforeEach(() => {
  vi.mocked(block).mockImplementation((rule): Hit => ({
    action: "block",
    rule,
    message: rule,
  }));
});

describe("SECRET_PATH and SECRET_SAFE", () => {
  it("matches key and token material under .kore/, when it starts a word", () => {
    expect(SECRET_PATH.test("cat .kore/keys/writer.pem")).toBe(true);
    expect(SECRET_PATH.test("cat .kore/state/herdr-token")).toBe(true);
    expect(SECRET_PATH.test("cat x.kore/keys/writer.pem")).toBe(false);
    expect(SECRET_PATH.test("cat .kore/state/journal.jsonl")).toBe(false);
  });

  it("treats only the read-only commands as safe to name the material", () => {
    expect([...SECRET_SAFE].sort()).toEqual(["[", "ls", "stat", "test"]);
  });
});

describe("namesSecretPath", () => {
  it("is true when a file reader or copier takes protected material as an operand", () => {
    expect(namesSecretPath(["cat", ".kore/keys/writer.pem"])).toBe(true);
    expect(
      namesSecretPath(["cp", ".kore/state/herdr-token", "/tmp/copy"]),
    ).toBe(true);
    expect(
      namesSecretPath(["gh", "pr", "create", "--body-file", ".kore/keys/a"]),
    ).toBe(true);
  });

  it("is true when a redirect writes to or reads from protected material", () => {
    expect(namesSecretPath(["echo", "x", ">", ".kore/keys/writer.pem"])).toBe(
      true,
    );
    expect(namesSecretPath(["echo", "x", ">.kore/keys/writer.pem"])).toBe(true);
    expect(namesSecretPath(["sort", "<", ".kore/state/herdr-token"])).toBe(
      true,
    );
  });

  it("is true when a reader takes the path after a message-style flag", () => {
    expect(
      namesSecretPath(["sort", "-m", ".kore/keys/writer.pem", "other"]),
    ).toBe(true);
    expect(namesSecretPath(["cat", "--title", ".kore/keys/writer.pem"])).toBe(
      true,
    );
  });

  it("is false when a command names the path only in its message", () => {
    expect(
      namesSecretPath(["git", "commit", "-m", "rotate .kore/keys/writer.pem"]),
    ).toBe(false);
    expect(
      namesSecretPath([
        "gh",
        "pr",
        "create",
        "--body",
        ".kore/keys/writer.pem",
      ]),
    ).toBe(false);
    expect(namesSecretPath(["gh", "pr", "create", "--body=.kore/keys/a"])).toBe(
      false,
    );
  });

  it("is false when echo or printf prints the path as text", () => {
    expect(namesSecretPath(["echo", ".kore/keys/writer.pem"])).toBe(false);
    expect(namesSecretPath(["printf", "%s", ".kore/state/herdr-token"])).toBe(
      false,
    );
  });
});

describe("namesSecretPath with scripts and substitutions", () => {
  it("is true when a reader takes a spaced word that holds protected material as an operand", () => {
    expect(namesSecretPath(["cat", "my copy .kore/keys/writer.pem"])).toBe(
      true,
    );
  });

  it("is true when an interpreter runs a script that names protected material, even with spaces", () => {
    expect(namesSecretPath(["bash", "-c", "cat .kore/keys/writer.pem"])).toBe(
      true,
    );
    expect(namesSecretPath(["sh", "-c", "cat .kore/keys/writer.pem"])).toBe(
      true,
    );
    expect(
      namesSecretPath([
        "python3",
        "-c",
        "open('.kore/keys/writer.pem').read()",
      ]),
    ).toBe(true);
  });

  it("is true when a command substitution in a message or an echo reads protected material", () => {
    expect(
      namesSecretPath(["git", "commit", "-m", "$(cat .kore/keys/writer.pem)"]),
    ).toBe(true);
    expect(namesSecretPath(["echo", "$(cat .kore/keys/writer.pem)"])).toBe(
      true,
    );
    expect(
      namesSecretPath(["gh", "pr", "create", "--body=`cat .kore/keys/a`"]),
    ).toBe(true);
  });
});

describe("secretBlock and keychainBlock", () => {
  it("blocks secret material under the secret-path rule, pointing to a kore command that streams it", () => {
    expect(secretBlock()).toEqual({
      action: "block",
      rule: "secret-path",
      message: "secret-path",
    });
    expect(block).toHaveBeenCalledWith(
      "secret-path",
      expect.stringContaining(
        "Instead, use a kore command that streams the secret through stdin",
      ),
    );
  });

  it("blocks a read of the kore.* keychain items, naming session spawn as the fix", () => {
    keychainBlock();
    expect(block).toHaveBeenCalledWith(
      "secret-path",
      expect.stringContaining("Instead, use `session spawn`"),
    );
  });
});

describe("readsKoreKeychain", () => {
  it("is true for a keychain dump or export, and for a find of a kore.* item", () => {
    expect(readsKoreKeychain("security", ["dump-keychain"])).toBe(true);
    expect(readsKoreKeychain("security", ["export", "-k", "login"])).toBe(true);
    expect(
      readsKoreKeychain("security", [
        "find-generic-password",
        "-s",
        "kore.judge",
      ]),
    ).toBe(true);
  });

  it("is false for a find of another item, and for any command other than security", () => {
    expect(
      readsKoreKeychain("security", ["find-generic-password", "-s", "other"]),
    ).toBe(false);
    expect(readsKoreKeychain("ls", ["dump-keychain"])).toBe(false);
  });
});

describe("loadSopsPatterns", () => {
  it("reads each path_regex in .sops.yaml as a pattern, unquoting it", async () => {
    const files = {
      "/repo/.sops.yaml":
        "creation_rules:\n  - path_regex: 'infra/.*\\.enc\\.yaml$'\n  - path_regex: secrets/x\n",
    };
    const patterns = await loadSopsPatterns(ctxFiles(files));
    expect(patterns).toHaveLength(2);
    expect(patterns[0]?.test("infra/a.enc.yaml")).toBe(true);
    expect(patterns[0]?.test("infra/a.yaml")).toBe(false);
    expect(patterns[1]?.test("secrets/x")).toBe(true);
  });

  it("returns no patterns when the config is absent, and skips one that does not parse", async () => {
    expect(await loadSopsPatterns(ctxFiles({}))).toEqual([]);
    const broken = {
      "/repo/.sops.yaml": "  - path_regex: [unclosed\n  - path_regex: ok\n",
    };
    expect(
      (await loadSopsPatterns(ctxFiles(broken))).map((p) => p.source),
    ).toEqual(["ok"]);
  });
});

describe("sopsBlock", () => {
  it("blocks a plaintext write to an encrypted path, naming the path and sops as the fix", () => {
    sopsBlock("infra/secrets.enc.yaml");
    expect(block).toHaveBeenCalledWith(
      "sops-plaintext",
      expect.stringContaining(
        "infra/secrets.enc.yaml is an encrypted secret path",
      ),
    );
    expect(vi.mocked(block).mock.calls[0]?.[1]).toContain("sops <path>");
  });
});
