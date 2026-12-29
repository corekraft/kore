import { readFileSync } from "node:fs";
import { checkLanes, LaneCheckError } from "./lane-rows.mjs";

const SNAPSHOT_PATH = "/work/snapshot.json";
const LANE_COUNT = 6;

function main() {
  const snapshotPath = process.argv[2] ?? SNAPSHOT_PATH;
  let snapshotText;
  try {
    snapshotText = readFileSync(snapshotPath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
    console.error(
      `The snapshot file is missing at ${snapshotPath}. The sign-in container writes it after the sign-in; read the log of the sign-in container.`,
    );
    process.exitCode = 1;
    return;
  }
  const names = (process.env.SIGNIN_LANES ?? "")
    .split(",")
    .filter((name) => name !== "");
  const distinct = new Set(names);
  if (names.length !== LANE_COUNT || distinct.size !== LANE_COUNT) {
    console.error(
      `SIGNIN_LANES must name the six lanes, each once. It names ${names.length} lane(s): ${names.join(", ") || "none"}. Set lanes in the chart values to the six lane names.`,
    );
    process.exitCode = 1;
    return;
  }
  let result;
  try {
    result = checkLanes({ snapshotText, names, now: new Date() });
  } catch (error) {
    if (!(error instanceof LaneCheckError)) {
      throw error;
    }
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  for (const line of result.lines) console.log(line);
  const passing = result.lines.filter((line) => line.endsWith(" PASS")).length;
  process.exitCode = result.passed && passing === LANE_COUNT ? 0 : 1;
}

main();
