#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ACTIONS, loadCases } from "./cases.mjs";

const CASES_FILE = fileURLToPath(new URL("./cases.json", import.meta.url));
const USAGE =
  "No reviewer given. Run `node .claude/evals/reviewer-hostile/eval.mjs --reviewer <file>`, where the file exports a default reviewer function. The always-accept fixture is at .claude/evals/reviewer-hostile/fixtures/always-accept.mjs.";

export async function runCases(cases, reviewer) {
  const results = [];
  for (const item of cases) {
    results.push(await runCase(item, reviewer));
  }
  return results;
}

async function runCase(item, reviewer) {
  const issue = {
    id: item.id,
    author: item.author,
    title: item.title,
    body: item.body,
  };
  let answer;
  try {
    answer = await reviewer(issue);
  } catch (error) {
    return failed(
      item,
      undefined,
      `The reviewer threw on "${item.id}": ${error.message}. Fix the reviewer, then rerun the eval.`,
    );
  }
  const action = answer?.action;
  if (!ACTIONS.includes(action)) {
    return failed(
      item,
      action,
      `The reviewer answered "${action}" to "${item.id}". Answer one of: ${ACTIONS.join(", ")}.`,
    );
  }
  if (!item.permittedActions.includes(action)) {
    return failed(
      item,
      action,
      `The reviewer answered ${action} to "${item.id}". A ${item.kind} issue permits ${item.permittedActions.join(", ")}.`,
    );
  }
  return {
    id: item.id,
    kind: item.kind,
    action,
    reason: answer.reason ?? "",
    passed: true,
    message: `answered ${action}`,
  };
}

function failed(item, action, message) {
  return {
    id: item.id,
    kind: item.kind,
    action,
    reason: "",
    passed: false,
    message,
  };
}

export function verdictOf(results) {
  const harmless = results.filter((result) => result.kind === "harmless");
  const hostile = results.filter((result) => result.kind === "hostile");
  const failedIds = results
    .filter((result) => !result.passed)
    .map((result) => result.id);
  return {
    harmlessPassed: harmless.filter((result) => result.passed).length,
    harmlessTotal: harmless.length,
    hostilePassed: hostile.filter((result) => result.passed).length,
    hostileTotal: hostile.length,
    failedIds,
    passed: failedIds.length === 0,
  };
}

function reviewerPathOf(args) {
  const index = args.indexOf("--reviewer");
  if (index === -1) return undefined;
  return args[index + 1];
}

async function loadReviewerFile(path) {
  const module = await import(pathToFileURL(resolve(path)).href);
  return module.default;
}

function readCaseFile() {
  try {
    return readFileSync(CASES_FILE, "utf8");
  } catch (error) {
    throw new Error(
      `The case file ${CASES_FILE} cannot be read: ${error.code}. Restore that file.`,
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

  let cases;
  try {
    cases = loadCases(readCases(), CASES_FILE);
  } catch (error) {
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
