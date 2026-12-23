import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { client } from "./client.mjs";
import { setUp } from "./setup.mjs";

async function fromGit(name) {
  try {
    return JSON.parse(await readFile(`/setup/${name}`, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

await setUp({
  ate: client(execFile),
  write: async (name, content) => {
    await writeFile(`/work/${name}`, content);
    return `/work/${name}`;
  },
  log: (line) => console.log(line),
  atespace: process.argv[2],
  policy: await fromGit("access-policy.json"),
  template: await fromGit("actor-template.json"),
});
