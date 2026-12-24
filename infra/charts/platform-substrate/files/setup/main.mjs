import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { client } from "./client.mjs";
import { gitFiles, setUp } from "./setup.mjs";

await setUp({
  ate: client(execFile),
  write: async (name, content) => {
    await writeFile(`/work/${name}`, content);
    return `/work/${name}`;
  },
  log: (line) => console.log(line),
  atespace: process.argv[2],
  ...(await gitFiles((name) => readFile(`/setup/${name}`, "utf8"))),
});
