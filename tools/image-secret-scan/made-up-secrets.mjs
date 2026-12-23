import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

const made = (prefix, alphabet, length) =>
  prefix.join("-") + Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join("");

const MAKERS = {
  "claude-token": () => made(["sk", "ant", "api03", ""], LETTERS, 80),
  "age-secret-key": () => made(["AGE", "SECRET", "KEY", "1"], "QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L", 58),
};

export function madeUpSecrets() {
  const rules = readFileSync(new URL("rules.yaml", import.meta.url), "utf8");
  return [...rules.matchAll(/^ {2}- name: (\S+)$/gm)].map(([, name]) => {
    const make = MAKERS[name];
    if (make === undefined) {
      throw new Error(
        `No made-up value for the rule ${name} of rules.yaml. Add a maker for it to tools/image-secret-scan/made-up-secrets.mjs.`,
      );
    }
    return { name, value: make() };
  });
}
