import { readFileSync } from "node:fs";
import { digestJob } from "./job.mjs";

const token = "/var/run/secrets/kubernetes.io/serviceaccount/token";

try {
  const { passed, lines } = await digestJob({
    mode: process.argv[2],
    env: process.env,
    token: readFileSync(token, "utf8"),
    fetch,
    now: () => new Date(),
  });
  for (const line of lines) console.log(line);
  process.exitCode = passed ? 0 : 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
