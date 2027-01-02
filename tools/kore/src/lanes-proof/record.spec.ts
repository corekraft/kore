import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { lanesProofRecord, parseCalls } from "./record.js";

const root = "/work/kore";
const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const insideToken = [
  "eyJhbGciOiJSUzI1NiJ9",
  "eyJzdWIiOiJpbnNpZGUtdXNlciJ9",
  "aW5zaWRlLXNpZ25hdHVyZQ",
].join(".");
const outsideToken = [
  "eyJhbGciOiJSUzI1NiJ9",
  "eyJzdWIiOiJvdXRzaWRlLXVzZXIifQ",
  "b3V0c2lkZS1zaWduYXR1cmU",
].join(".");
const calls = [
  { user: "inside-user", scopes: "read", method: "GET", path: "/wayfinder" },
  { user: "outside-user", scopes: "write", method: "GET", path: "/wayfinder" },
];
const answer = (stdout: string): RunResult => ({ stdout, stderr: "", code: 0 });

function fakeRunner(failure?: { code: number }) {
  const run = async (command: string, args: readonly string[]) => {
    if (command === "git") {
      return answer(`${commit}\n`);
    }
    const url = args[args.length - 1] ?? "";
    if (url.includes("18081/token")) {
      const user = new URL(url).searchParams.get("user");
      return answer(`${user === "inside-user" ? insideToken : outsideToken}\n`);
    }
    if (failure !== undefined) {
      throw Object.assign(new Error(`${args.join(" ")} failed`), {
        result: { code: failure.code, stdout: "" },
      });
    }
    const header = args[args.indexOf("--header") + 1] ?? "";
    return header === `Authorization: Bearer ${insideToken}`
      ? answer('{"version":7}\n200')
      : answer('{"error":"forbidden"}\n403');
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
  expect(text).toContain("Bearer <token>");
  expect(text).not.toContain(insideToken);
  expect(text).not.toContain(outsideToken);
});

test("the text shows the answer of the inside user and the refusal of the outside user", async () => {
  const { runner } = fakeRunner();
  const text = await lanesProofRecord({ root, runner, calls });
  expect(text).toContain('{"version":7}');
  expect(text).toContain("Answer: `200`");
  expect(text).toContain('{"error":"forbidden"}');
  expect(text).toContain("Answer: `403`");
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

const refusal = (text: string | undefined) => {
  try {
    parseCalls(text);
    return "";
  } catch (error) {
    return (error as Error).message;
  }
};

test("parseCalls refuses a run with no calls, and shows the form it needs", () => {
  expect(refusal(undefined)).toContain("No calls were given");
});

test("parseCalls refuses a list that is not JSON", () => {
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
