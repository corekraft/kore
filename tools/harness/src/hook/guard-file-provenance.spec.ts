import { describe, expect, it } from "vitest";
import { evaluateFile } from "./guard-file.js";
import type { GuardContext } from "./guard-verdict.js";

const ROOT = "/repo";
const LOCAL = "infra/environments/local/environment.yaml";
const VPS = "infra/environments/vps/environment.yaml";
const IDEA = "docs/ideas/42.md";
const FLAG_ON = '"features": { "judge-merge": true }';
const PROVENANCE_ON = '"features": { "proof-provenance": true }';
const PROVENANCE_OFF = '"features": { "proof-provenance": false }';
const ENOENT = Object.assign(new Error("ENOENT"), { code: "ENOENT" });

function ctxWith(files: Record<string, string> = {}): GuardContext {
  const readFile = (path: string) => {
    const text = files[path.slice(`${ROOT}/`.length)];
    return text === undefined ? Promise.reject(ENOENT) : Promise.resolve(text);
  };
  return {
    root: ROOT,
    readFile,
    cwd: ROOT,
    home: "/home/test",
    globMatches: () => Promise.resolve(false),
    modeOf: () => "enforce",
    denyRules: [],
  };
}

describe("the flag-activation command names --path while the local overlay turns proof-provenance on", () => {
  it("names --path with the flagged path when the local overlay has proof-provenance on", async () => {
    const verdict = await evaluateFile(
      "Write",
      { content: FLAG_ON },
      VPS,
      ctxWith({ [LOCAL]: PROVENANCE_ON }),
    );
    expect(verdict).toMatchObject({
      rule: "flag-activation",
      message: expect.stringContaining(
        "--environment <env> --path <flagged path>",
      ),
    });
  });

  it("leaves --path out when the local overlay has proof-provenance off, or no local overlay", async () => {
    const off = await evaluateFile(
      "Write",
      { content: FLAG_ON },
      VPS,
      ctxWith({ [LOCAL]: PROVENANCE_OFF }),
    );
    const none = await evaluateFile(
      "Write",
      { content: FLAG_ON },
      VPS,
      ctxWith(),
    );
    for (const verdict of [off, none]) {
      expect(verdict).toMatchObject({
        rule: "flag-activation",
        message: expect.not.stringContaining("--path"),
      });
    }
  });
});

describe("the idea outcome command names --path for a flag live run, which it cannot read the flag of", () => {
  it("says a live run of a flag also takes --path while proof-provenance is on", async () => {
    const verdict = await evaluateFile(
      "Write",
      { content: "## Outcome\nconfirmed" },
      IDEA,
      ctxWith(),
    );
    expect(verdict).toMatchObject({
      rule: "idea-outcome",
      message: expect.stringContaining(
        "A live run of a flag also takes --flag, --environment and, while proof-provenance is on, --path.",
      ),
    });
  });
});
