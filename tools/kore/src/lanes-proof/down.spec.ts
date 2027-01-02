import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { lanesProofDown } from "./down.js";

const root = "/work/kore";
const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";

function fakeRunner(listing: string) {
  const answer = (line: string) => {
    if (line.startsWith("git rev-parse")) {
      return `${commit}\n`;
    }
    if (line.includes("label=com.docker.compose.project=lanes-proof")) {
      return listing;
    }
    if (line.startsWith("docker images")) {
      return `kore-lanes-proof:${commit}\nkore-lanes-proof:8a1b2c3d4e5f60718293a4b5c6d7e8f901234567\n`;
    }
    return "";
  };
  const calls: string[] = [];
  const runner = {
    run: vi.fn(async (command: string, args: readonly string[]) => {
      const line = [command, ...args].join(" ");
      calls.push(line);
      return { stdout: answer(line), stderr: "", code: 0 };
    }),
  } as unknown as Runner;
  return { runner, calls };
}

test("down refuses containers of another commit, and stops nothing", async () => {
  const { runner, calls } = fakeRunner(`${root}/tools/kore/src/lanes-proof\tkore-lanes-proof:8a1b2c3d4e5f60718293a4b5c6d7e8f901234567\n`);
  await expect(lanesProofDown({ root, runner })).rejects.toThrow("lanes-proof has containers of commit 8a1b2c3d4e5f60718293a4b5c6d7e8f901234567");
  expect(calls.some((line) => line.includes(" down --volumes"))).toBe(false);
});

test("down stops the plain project, then removes every kore-lanes-proof image", async () => {
  const { runner, calls } = fakeRunner("");
  await lanesProofDown({ root, runner });
  const stopped = calls.findIndex((line) => line.includes(" down --volumes --remove-orphans"));
  const removed = calls.findIndex((line) => line.startsWith("docker image rm kore-lanes-proof:"));
  expect(stopped).toBeGreaterThanOrEqual(0);
  expect(removed).toBeGreaterThan(stopped);
  expect(calls[removed]).toContain("kore-lanes-proof:8a1b2c3d4e5f60718293a4b5c6d7e8f901234567");
  expect(calls[removed]).toContain(`kore-lanes-proof:${commit}`);
});
