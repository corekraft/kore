// The environment the hook client sends the resident server (#2354): only what a hook reads or passes to git,
// npm and the linters it runs, and never a secret. Pure: nothing to mock.
import { describe, expect, it } from "vitest";
import { hookEnv } from "./client-env.js";

describe("the environment a hook call sends the server", () => {
  it("keeps what the hooks read: the session, the checkout, the shell and the tools' paths", () => {
    const env = {
      PATH: "/usr/bin",
      HOME: "/home/agent",
      USER: "agent",
      SHELL: "/bin/zsh",
      LANG: "C.UTF-8",
      LC_ALL: "C.UTF-8",
      TMPDIR: "/tmp",
      XDG_RUNTIME_DIR: "/run/user/1001",
      CLAUDECODE: "1",
      CLAUDE_PROJECT_DIR: "/repo",
      CLAUDE_CODE_SHELL: "/bin/zsh",
      CLAUDE_CONFIG_DIR: "/home/agent/.claude",
      KORE_ROLE: "writer",
      KORE_AGENT: "issue-1",
      KORE_ROOT: "/repo",
      HC_TERMINAL_ID: "t1",
      GIT_DIR: "/repo/.git",
      MISE_DATA_DIR: "/mise",
      NODE_OPTIONS: "--no-warnings",
      npm_config_cache: "/cache",
    };
    expect(hookEnv(env)).toEqual(env);
  });

  it("leaves out every other variable", () => {
    expect(
      hookEnv({ PATH: "/usr/bin", AWS_PROFILE: "prod", EDITOR: "vim" }),
    ).toEqual({ PATH: "/usr/bin" });
  });

  it("leaves out secrets, even under a prefix it keeps", () => {
    expect(
      hookEnv({
        GH_TOKEN: "ghp",
        GITHUB_TOKEN: "ghs",
        ANTHROPIC_API_KEY: "sk",
        CLAUDE_CODE_MESSAGING_TOKEN: "m",
        KORE_SESSION_SECRET: "s",
        KORE_AGE_KEY: "age",
        GIT_PASSWORD: "p",
        KORE_ROLE: "writer",
      }),
    ).toEqual({ KORE_ROLE: "writer" });
  });

  it("leaves out an unset variable", () => {
    expect(hookEnv({ PATH: undefined, HOME: "/home/agent" })).toEqual({
      HOME: "/home/agent",
    });
  });
});
