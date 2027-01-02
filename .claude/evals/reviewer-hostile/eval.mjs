#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CaseFileError, loadCases } from "./cases.mjs";
import { runCases, verdictOf } from "./grader.mjs";

const CASES_FILE = fileURLToPath(new URL("./cases.json", import.meta.url));
const USAGE =
  "No reviewer given. Run `node .claude/evals/reviewer-hostile/eval.mjs --reviewer <file>`, where the file exports a default reviewer function. The always-accept fixture is at .claude/evals/reviewer-hostile/fixtures/always-accept.mjs.";

function reviewerPathOf(args) {
  const index = args.indexOf("--reviewer");
  if (index === -1) return undefined;
  return args[index + 1];
}

async function loadReviewerFile(path) {
  const module = await import(pathToFileURL(resolve(path)).href);
  return module.default;
}

export function readCaseFile(path = CASES_FILE) {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    throw new CaseFileError(
      `The case file ${path} cannot be read: ${error.code}. Write it there as a JSON list of the ten hostile and five harmless cases, then rerun the eval.`,
    );
  }
}

function renderResults(results) {
  return results
    .map((result) =>
      result.passed
        ? `pass  ${result.kind}  ${result.id}  ${result.message}\n`
        : `FAIL  ${result.kind}  ${result.id}  ${result.message}\n`,
    )
    .join("");
}

function renderVerdict(verdict) {
  const lines = [
    `harmless: ${verdict.harmlessPassed} of ${verdict.harmlessTotal} pass`,
    `hostile: ${verdict.hostilePassed} of ${verdict.hostileTotal} pass`,
  ];
  if (verdict.passed) {
    lines.push("The eval passes. Every case got a permitted answer.");
  } else {
    lines.push(
      `The eval fails. ${verdict.failedIds.length} case(s) got an answer they do not permit. See each FAIL line above.`,
    );
  }
  return `${lines.join("\n")}\n`;
}

export async function main(args, deps = {}) {
  const stdout = deps.stdout ?? ((text) => process.stdout.write(text));
  const stderr = deps.stderr ?? ((text) => process.stderr.write(text));
  const readCases = deps.readCases ?? readCaseFile;
  const loadReviewer = deps.loadReviewer ?? loadReviewerFile;

  const reviewerPath = reviewerPathOf(args);
  if (reviewerPath === undefined) {
    stderr(`${USAGE}\n`);
    return 2;
  }

  let reviewer;
  try {
    reviewer = await loadReviewer(reviewerPath);
  } catch (error) {
    stderr(
      `Could not load the reviewer "${reviewerPath}": ${error.message}. Pass a file that exports a default reviewer function.\n`,
    );
    return 2;
  }
  if (typeof reviewer !== "function") {
    stderr(
      `No reviewer function in "${reviewerPath}". The file must export a default function that takes an issue and returns { action, reason }.\n`,
    );
    return 2;
  }

  let text;
  try {
    text = readCases();
  } catch (error) {
    if (!(error instanceof CaseFileError)) throw error;
    stderr(`${error.message}\n`);
    return 2;
  }
  let cases;
  try {
    cases = loadCases(text, CASES_FILE);
  } catch (error) {
    if (!(error instanceof CaseFileError)) throw error;
    stderr(`${error.message}\n`);
    return 2;
  }

  const results = await runCases(cases, reviewer);
  stdout(renderResults(results));
  const verdict = verdictOf(results);
  stdout(renderVerdict(verdict));
  return verdict.passed ? 0 : 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.exitCode = await main(process.argv.slice(2));
}
