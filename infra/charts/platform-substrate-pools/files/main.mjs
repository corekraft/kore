import { readFile } from "node:fs/promises";
import { createPools } from "./pools.mjs";

await createPools({
  fetch,
  token: await readFile(
    "/var/run/secrets/kubernetes.io/serviceaccount/token",
    "utf8",
  ),
  log: (line) => console.log(line),
});
