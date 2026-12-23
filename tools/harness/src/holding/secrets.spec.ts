import { describe, expect, it } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { HoldingError } from "./manifest.js";
import { requireClean } from "./secrets.js";

const PREFIX = ["sk", "ant", ""].join("-");
const MADE_UP = "made-up-value-0123456789".repeat(2);
const CLEAN: RunResult = { stdout: "", stderr: "", code: 0 };

function scanner(result: RunResult = CLEAN) {
  const inputs: (string | undefined)[] = [];
  const runner: Runner = {
    run(command, _, options) {
      expect(command).toBe("trufflehog");
      inputs.push(options?.input);
      return Promise.resolve(result);
    },
  };
  return { runner, inputs };
}

const refusedWith = (runner: Runner, text: string) =>
  requireClean(runner, "/repo", [{ where: "`a.txt`", text }]).then(
    () => undefined,
    (error: unknown) => {
      expect(error).toBeInstanceOf(HoldingError);
      return (error as Error).message;
    },
  );

describe("requireClean", () => {
  it("gives each text to the pinned scanner and passes a clean one", async () => {
    const { runner, inputs } = scanner();

    await requireClean(runner, "/repo", [
      { where: "`a.txt`", text: "first" },
      { where: "`b.txt`", text: "second" },
    ]);

    expect(inputs).toEqual(["first", "second"]);
  });

  it("refuses what the scanner flags, by its place and detector and not its value", async () => {
    const { runner } = scanner({
      stdout: JSON.stringify({ DetectorName: "Github", Raw: MADE_UP }),
      stderr: "",
      code: 183,
    });

    const message = await refusedWith(runner, `key = ${MADE_UP}`);

    expect(message).toContain("`a.txt` holds a secret");
    expect(message).toContain("Github");
    expect(message).toContain("report the holding commit");
    expect(message).not.toContain(MADE_UP);
  });

  it.each([
    ["a sign-in token", `value ${PREFIX}oat01-${MADE_UP}`],
    ["a sign-in file", `{"claudeAiOauth": {"scopes": []}}`],
    ["an escaped sign-in file", `"{\\"claudeAiOauth\\": {}}"`],
    ["a token field", `{"refreshToken": "${MADE_UP}"}`],
    ["an access token field", `{"accessToken": "${MADE_UP}"}`],
    ["an escaped token field", `"{\\"accessToken\\": \\"${MADE_UP}\\"}"`],
  ])(
    "refuses %s of Claude, which the scanner does not flag",
    async (_, text) => {
      const message = await refusedWith(scanner().runner, text);

      expect(message).toContain("`a.txt` holds a secret");
      expect(message).toContain("Claude credential");
      expect(message).not.toContain(MADE_UP);
    },
  );

  it("refuses when the scanner cannot run, and says how to install it", async () => {
    const { runner } = scanner({
      stdout: "",
      stderr: "spawn trufflehog ENOENT",
      code: 127,
    });

    const message = await refusedWith(runner, "clean");

    expect(message).toContain("spawn trufflehog ENOENT");
    expect(message).toContain("mise install");
  });
});
