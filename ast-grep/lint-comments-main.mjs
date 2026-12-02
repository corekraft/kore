import { execFileSync } from "node:child_process";
import {
  closeSync,
  lstatSync,
  openSync,
  readFileSync,
  readSync,
} from "node:fs";
import { lintComments } from "./lint-comments.mjs";
import { scanLineStartComments } from "./rules/line-start-comments.mjs";

const exemptions = JSON.parse(
  readFileSync(new URL("./exemptions.json", import.meta.url), "utf8"),
);

function readHead(path) {
  const descriptor = openSync(path, "r");
  try {
    const buffer = Buffer.alloc(128);
    const length = readSync(descriptor, buffer, 0, buffer.length, 0);
    return buffer.subarray(0, length).toString("utf8");
  } finally {
    closeSync(descriptor);
  }
}

function runAstGrep(files) {
  const chunkSize = 500;
  const outputs = [];
  for (let start = 0; start < files.length; start += chunkSize) {
    const chunk = files.slice(start, start + chunkSize);
    try {
      outputs.push(
        execFileSync("ast-grep", ["scan", "--json=stream", ...chunk], {
          encoding: "utf8",
          maxBuffer: 1 << 30,
          stdio: ["ignore", "pipe", "ignore"],
        }),
      );
    } catch (error) {
      if (error.status !== 1 || typeof error.stdout !== "string") throw error;
      outputs.push(error.stdout);
    }
  }
  return outputs.join("\n");
}

const deps = {
  runAstGrep,
  readHead,
  isSymlink: (path) => lstatSync(path).isSymbolicLink(),
  lineStart: (path) => scanLineStartComments(path, readFileSync(path, "utf8")),
};

const files = process.argv.slice(2).filter((argument) => argument !== "--");
const { report, exitCode } = lintComments({
  files: files.length > 0 ? files : undefined,
  tracked: () =>
    execFileSync("git", ["ls-files", "-z"], {
      encoding: "utf8",
      maxBuffer: 1 << 28,
    })
      .split("\0")
      .filter(Boolean),
  deps,
  exemptions,
});
console.log(JSON.stringify(report));
process.exitCode = exitCode;
