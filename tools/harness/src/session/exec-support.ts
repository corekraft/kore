import { vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { CliDeps, RunResult } from "../runtime/index.js";
import type { FakeDeps } from "./deps-support.js";

export const MAIN = "/repo";
export const HOME = "/home/agent";
export const STORE = `${HOME}/.config/kore/identities.sops.json`;
export const AGE_KEY = `${HOME}/.config/sops/age/keys.txt`;
export const WIZARD = "tools/harness/wizards/identities.sh";
export const BUNDLE_URL = "file:///repo/skills/bin/harness.mjs";
export const WORKTREE_BUNDLE_URL =
  "file:///repo/.claude/worktrees/w/skills/bin/harness.mjs";
const PEM = "-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----\n";
export const STORE_ITEMS: Record<string, string> = {
  "kore.writer.app-id": "12345",
  "kore.writer.installation-id": "678",
  "kore.writer.private-key": Buffer.from(PEM).toString("base64"),
};
export const MINTED = "ghs_minted_writer";
export const INHERITED = "ghs_inherited_sentinel";
export const OWNER = "gho_owner_token";
export const INPUT = {
  role: "writer",
  name: "fix-x",
  model: "claude-opus-5-5",
  effort: "high",
  brief: "Fix the bug.\nThen report.",
};
export const AGENT_JSON: Record<string, string> = {
  writer:
    '{"writer":{"description":"Changes files.","prompt":"You change files.","tools":["Bash","Edit"],"model":"claude-haiku-5-5","effort":"medium"}}',
  reader:
    '{"reader":{"description":"Reads files.","prompt":"You read files.","model":"claude-haiku-5-5","effort":"low"}}',
};
export const DEFINITIONS: Record<string, string> = {
  writer: `---
name: writer
description: Changes files.
model: claude-haiku-5-5
effort: medium
tools: Bash, Edit
---

You change files.
`,
  reader: `---
name: reader
description: Reads files.
model: claude-haiku-5-5
effort: low
---

You read files.
`,
};
export const argvFor = (role: string): string[] => [
  "--agent",
  role,
  "--agents",
  AGENT_JSON[role] ?? "",
  "--model",
  "claude-opus-5-5",
  "--effort",
  "high",
  "--permission-mode",
  "bypassPermissions",
  "--setting-sources",
  "user",
  "--settings",
  "/repo/.claude/settings.json",
  "Fix the bug.\nThen report.",
];
export const ARGV = [
  "--agent",
  "writer",
  "--agents",
  AGENT_JSON.writer ?? "",
  "--model",
  "claude-opus-5-5",
  "--effort",
  "high",
  "--permission-mode",
  "bypassPermissions",
  "--setting-sources",
  "user",
  "--settings",
  "/repo/.claude/settings.json",
  "Fix the bug.\nThen report.",
];
export const VERSION = "2.1.330 (Claude Code)\n";
export const HELP = [
  "  --agent <agent>  Agent for the session",
  "  --agents <json-or-file>  Agent definitions",
  "  --model <model>  Model for the session",
  "  --effort <level>  Effort level",
  "  --permission-mode <mode>  Permission mode",
  "  --setting-sources <sources>  Setting sources",
  "  --settings <file>  Settings file",
].join("\n");
export const SCRUBBED = { HOME, HC_TERMINAL_ID: "t7" };

export interface Replies {
  help?: RunResult;
  version?: RunResult;
  claude?: RunResult;
  sops?: RunResult;
  curl?: RunResult;
  gh?: RunResult;
}

export interface Signer {
  update(data: string): Signer;
  sign(key: string): Buffer;
}

export function signer(): Signer {
  const self: Signer = {
    update: () => self,
    sign: () => Buffer.from("signed"),
  };
  return self;
}

export function flags(features: Record<string, boolean>): void {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features,
  });
}

function claudeAnswer(args: readonly string[], replies: Replies): RunResult {
  if (args[0] === "--help") {
    return replies.help ?? { stdout: HELP, stderr: "", code: 0 };
  }
  if (args[0] === "--version") {
    return replies.version ?? { stdout: VERSION, stderr: "", code: 0 };
  }
  return replies.claude ?? { stdout: "", stderr: "", code: 0 };
}

export function answer(deps: FakeDeps, replies: Replies = {}): void {
  deps.runner.run.mockImplementation((command, args) => {
    if (command === "claude") {
      return Promise.resolve(claudeAnswer(args, replies));
    }
    if (command === "curl") {
      return Promise.resolve(
        replies.curl ?? {
          stdout: `{"token":"${MINTED}"}`,
          stderr: "",
          code: 0,
        },
      );
    }
    if (command === "gh") {
      return Promise.resolve(
        replies.gh ?? { stdout: `${OWNER}\n`, stderr: "", code: 0 },
      );
    }
    if (command === "sops") {
      const extract = args[args.indexOf("--extract") + 1] ?? "[]";
      const item = (JSON.parse(extract) as string[])[0] ?? "";
      const value = STORE_ITEMS[item];
      return Promise.resolve(
        replies.sops ??
          (value === undefined
            ? { stdout: "", stderr: "", code: 1 }
            : { stdout: `${value}\n`, stderr: "", code: 0 }),
      );
    }
    return Promise.resolve({
      stdout: "",
      stderr: `unexpected ${command}`,
      code: 127,
    });
  });
}

export const from = (deps: FakeDeps, bundleUrl?: string): CliDeps =>
  bundleUrl === undefined ? deps : { ...deps, bundleUrl };

export function claudeRuns(deps: FakeDeps): unknown[][] {
  return deps.runner.run.mock.calls.filter(
    ([command, args]) =>
      command === "claude" && args[0] !== "--help" && args[0] !== "--version",
  );
}

export const printed = (deps: FakeDeps): string =>
  [...deps.stdout.mock.calls, ...deps.stderr.mock.calls].flat().join("");

export function defaults(deps: FakeDeps): void {
  deps.platform = "linux";
  deps.env = { ...SCRUBBED };
  deps.fs.exists.mockResolvedValue(true);
  deps.fs.readFile.mockImplementation((path) => {
    const role = Object.keys(DEFINITIONS).find(
      (name) => path === `${MAIN}/.claude/agents/${name}.md`,
    );
    return role === undefined
      ? Promise.reject(Object.assign(new Error(path), { code: "ENOENT" }))
      : Promise.resolve(DEFINITIONS[role] ?? "");
  });
}
