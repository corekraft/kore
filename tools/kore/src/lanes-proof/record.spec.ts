import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import {
  lanesProofRecord,
  lanesProofRecordCommand,
  parseCalls,
} from "./record.js";

const { insideToken, outsideToken } = vi.hoisted(() => ({
  insideToken: [
    "eyJhbGciOiJSUzI1NiJ9",
    "eyJzdWIiOiJpbnNpZGUtdXNlciJ9",
    "aW5zaWRlLXNpZ25hdHVyZQ",
  ].join("."),
  outsideToken: [
    "eyJhbGciOiJSUzI1NiJ9",
    "eyJzdWIiOiJvdXRzaWRlLXVzZXIifQ",
    "b3V0c2lkZS1zaWduYXR1cmU",
  ].join("."),
}));

vi.mock("./up.js", () => ({
  lanesProofToken: async ({ user }: { user: string }) =>
    user === "inside-user" ? insideToken : outsideToken,
}));

const root = "/work/kore";
const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const otherCommit = "8a1b2c3d4e5f60718293a4b5c6d7e8f901234567";
const calls = [
  { user: "inside-user", scopes: "read", method: "GET", path: "/wayfinder" },
  { user: "outside-user", scopes: "write", method: "GET", path: "/wayfinder" },
];
const answer = (stdout: string): RunResult => ({ stdout, stderr: "", code: 0 });

function fakeRunner(options: { image?: string; code?: number } = {}) {
  const run = async (command: string, args: readonly string[]) => {
    if (command === "git") {
      return answer(`${commit}\n`);
    }
    if (command === "docker") {
      return answer(`${options.image ?? `kore-lanes-proof:${commit}`}\n`);
    }
    if (options.code !== undefined) {
      throw Object.assign(new Error(`${args.join(" ")} failed`), {
        result: { code: options.code, stdout: "" },
      });
    }
    const header = args[args.indexOf("--header") + 1] ?? "";
    const status =
      header === `Authorization: Bearer ${insideToken}` ? 200 : 403;
    return answer(`{"echo":"${header}"}\n${status}`);
  };
  return { runner: { run: vi.fn(run) } as Runner };
}

const failureOf = (promise: Promise<string>) =>
  promise.then(
    () => "",
    (error: Error) => error.message,
  );

test("the text names both users, the commit and the mock, and holds no token", async () => {
  const { runner } = fakeRunner();
  const text = await lanesProofRecord({ root, runner, calls });
  expect(text).toContain("`inside-user`");
  expect(text).toContain("`outside-user`");
  expect(text).toContain(`Commit: \`${commit}\``);
  expect(text).toContain("identity mock at `http://127.0.0.1:18081`");
  expect(text).not.toContain(insideToken);
  expect(text).not.toContain(outsideToken);
});

test("the text shows the answer of each user, with each token written as <token>", async () => {
  const { runner } = fakeRunner();
  const text = await lanesProofRecord({ root, runner, calls });
  expect(text).toContain("Answer: `200`");
  expect(text).toContain("Answer: `403`");
  expect(text).toContain('"echo":"Authorization: Bearer <token>"');
});

test("a run with no Lanes answering names kore lanes-proof up, and prints no token", async () => {
  const { runner } = fakeRunner({ code: 7 });
  const message = await failureOf(lanesProofRecord({ root, runner, calls }));
  expect(message).toContain("Run `kore lanes-proof up` first");
  expect(message).not.toContain(insideToken);
});

test("a call that curl refuses names the call, and does not say Lanes is down", async () => {
  const { runner } = fakeRunner({ code: 3 });
  const message = await failureOf(lanesProofRecord({ root, runner, calls }));
  expect(message).toContain("http://127.0.0.1:18080/wayfinder");
  expect(message).not.toContain("kore lanes-proof up");
  expect(message).not.toContain(insideToken);
});

test("a call that fails for another reason says to correct the cause and run again", async () => {
  const { runner } = fakeRunner({ code: 6 });
  const message = await failureOf(lanesProofRecord({ root, runner, calls }));
  expect(message).toContain(
    "Correct the cause above, then run `kore lanes-proof record` again",
  );
  expect(message).not.toContain(insideToken);
});

test("refuses to record unless a Lanes image of this commit runs", async () => {
  const wrongBuild = fakeRunner({ image: `kore-lanes-proof:${otherCommit}` });
  const noBuild = fakeRunner({ image: "" });
  const wrong = await failureOf(
    lanesProofRecord({ root, runner: wrongBuild.runner, calls }),
  );
  const none = await failureOf(
    lanesProofRecord({ root, runner: noBuild.runner, calls }),
  );
  expect(wrong).toContain("Run `kore lanes-proof up` at this checkout");
  expect(none).toContain("Run `kore lanes-proof up` at this checkout");
  expect(vi.mocked(wrongBuild.runner.run)).not.toHaveBeenCalledWith(
    "curl",
    expect.anything(),
  );
  expect(vi.mocked(noBuild.runner.run)).not.toHaveBeenCalledWith(
    "curl",
    expect.anything(),
  );
});

test("each call has a time limit, so a Lanes that never answers does not hold the record", async () => {
  const { runner } = fakeRunner();
  await lanesProofRecord({ root, runner, calls });
  const curl = vi
    .mocked(runner.run)
    .mock.calls.find(([command]) => command === "curl");
  expect(curl?.[1]).toContain("--max-time");
});

test("the record command reads the calls flag and writes the record with no token", async () => {
  const { runner } = fakeRunner();
  const write = vi
    .spyOn(process.stdout, "write")
    .mockImplementation(() => true);
  try {
    const flags = new Map<string, string | boolean>([
      ["calls", JSON.stringify(calls)],
    ]);
    const code = await lanesProofRecordCommand({
      repository: { root },
      runner,
      parsed: { flags },
    });
    const text = write.mock.calls.map(([chunk]) => String(chunk)).join("");
    expect(code).toBe(0);
    expect(text).toContain("# Lanes proof record");
    expect(text).not.toContain(insideToken);
  } finally {
    write.mockRestore();
  }
});

const refusal = (text: string | undefined) => {
  try {
    parseCalls(text);
    return "";
  } catch (error) {
    return (error as Error).message;
  }
};

test("parseCalls refuses a missing list, and a list that is not JSON", () => {
  expect(refusal(undefined)).toContain("No calls were given");
  expect(refusal("[inside")).toContain("--calls is not JSON");
});

test("parseCalls names the field that a call lacks", () => {
  expect(
    refusal('[{"user":"inside-user","scopes":"read","method":"GET"}]'),
  ).toContain("the field `path`");
});

test("parseCalls refuses a path with no leading slash, and names the fix", () => {
  expect(
    refusal('[{"user":"u","scopes":"read","method":"GET","path":"wayfinder"}]'),
  ).toContain("must start with /");
});
