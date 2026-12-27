import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const MINUTE_MS = 60_000;
const SILENT_AFTER_MS = 30 * MINUTE_MS;
const SNAPSHOT_PATH = "/work/snapshot.json";

export function checkLanes({ snapshotText, names, now }) {
  if (names.length === 0) {
    throw new Error("No lane names were given. Set lanes in the chart values to the six lane names.");
  }
  const rows = listOfLanes(snapshotText);
  const lines = [];
  let passed = true;
  for (const name of names) {
    const row = rows.find((candidate) => candidate.name === name);
    if (row === undefined) {
      lines.push(`${name} state=missing age=unknown FAIL`);
      passed = false;
      continue;
    }
    const ageMs = ageOf(name, row, now);
    const silent = ageMs >= SILENT_AFTER_MS;
    const state = silent ? "silent" : stateOf(name, row);
    const result = silent ? "FAIL" : "PASS";
    if (silent) passed = false;
    lines.push(`${name} state=${state} age=${Math.floor(ageMs / MINUTE_MS)}min ${result}`);
  }
  return { lines, passed };
}

function listOfLanes(snapshotText) {
  let answer;
  try {
    answer = JSON.parse(snapshotText);
  } catch {
    throw new Error(
      "The snapshot is not JSON. The cockpit answer that the sign-in container wrote does not parse; read the log of the sign-in container.",
    );
  }
  if (answer === null || typeof answer !== "object" || !Array.isArray(answer.lanes)) {
    throw new Error(
      "The snapshot holds no list named lanes. The cockpit adds it only when the flag undercurrent.cockpit-lanes is on; turn that flag on in the environment.",
    );
  }
  return answer.lanes;
}

function ageOf(name, row, now) {
  const postedMs = typeof row.asOf === "string" ? Date.parse(row.asOf) : Number.NaN;
  if (Number.isNaN(postedMs)) {
    throw new Error(`The lane ${name} has no readable asOf. Every lane in the cockpit answer must hold asOf, a UTC time.`);
  }
  const ageMs = now.getTime() - postedMs;
  if (ageMs < 0) {
    throw new Error(
      `The lane ${name} has an asOf later than the clock of the check. Read the clock of the cluster node that runs the check.`,
    );
  }
  return ageMs;
}

function stateOf(name, row) {
  if (!Array.isArray(row.blockers)) {
    throw new Error(`The lane ${name} has no readable blockers list. Every lane in the cockpit answer must hold blockers.`);
  }
  return row.blockers.length > 0 ? "blocked" : "ok";
}

function main() {
  let snapshotText;
  try {
    snapshotText = readFileSync(SNAPSHOT_PATH, "utf8");
  } catch {
    console.error(
      `The snapshot file is missing at ${SNAPSHOT_PATH}. The sign-in container writes it after the sign-in; read the log of the sign-in container.`,
    );
    process.exitCode = 1;
    return;
  }
  const names = (process.env.SIGNIN_LANES ?? "").split(",").filter((name) => name !== "");
  try {
    const result = checkLanes({ snapshotText, names, now: new Date() });
    for (const line of result.lines) console.log(line);
    process.exitCode = result.passed ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
