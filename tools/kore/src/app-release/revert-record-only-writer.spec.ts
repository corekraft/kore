import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const appRelease = new URL("./", import.meta.url);

const rejectedWrites = [
  /\.rejected\s*[+?]{0,2}=(?!=)/,
  /\brejected\s*:\s*\[/,
  /\brejected\s*\.\s*(?:push|splice|unshift|fill|sort|reverse|pop|shift)\s*\(/,
  /\bwithRejectedDigest\s*\(/,
];

function writeLines(text: string): string[] {
  return text
    .split("\n")
    .filter((line) => rejectedWrites.some((pattern) => pattern.test(line)));
}

function appReleaseSources() {
  return readdirSync(appRelease)
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts"))
    .map((file) => ({
      file,
      text: readFileSync(new URL(file, appRelease), "utf8"),
    }));
}

test("no source file in the app-release folder other than revert-record.ts writes to a rejected list", () => {
  const others = appReleaseSources().filter(
    ({ file }) => file !== "revert-record.ts",
  );
  const found = others.flatMap(({ file, text }) =>
    writeLines(text).map((line) => `${file}: ${line.trim()}`),
  );
  expect(others.length).toBeGreaterThan(0);
  expect(found).toEqual([]);
});

test("the writer check finds an assignment, an object literal, a push and a call that write a rejected list", () => {
  for (const line of [
    "component.rejected = [digest];",
    "const component = { digest, rejected: [digest] };",
    "component.rejected.push(digest);",
    "const next = withRejectedDigest(record, digest);",
  ]) {
    expect(writeLines(line)).toEqual([line]);
  }
});

test("the writer check passes a reader of the rejected list and the rejected port type", () => {
  expect(
    writeLines(
      [
        "rejected: RejectedListPort;",
        "await ports.rejected.rejectedDigests(service);",
        "if (component.rejected.includes(digest)) return;",
        "if (component.rejected === undefined) return;",
      ].join("\n"),
    ),
  ).toEqual([]);
});
