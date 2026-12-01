import { expect, test } from "vitest";
import { detectDocument } from "./plaintext-document.js";

// The detector is the unit under test: it is a pure function of one file's text, so each test
// passes a text and observes the findings it returns; no runner, no tree (ADR 0098).
const PEM = [
  "-----BEGIN RSA PRIVATE KEY-----",
  "MIIBOgIBAAJBAKj34GkxFhD9",
  "-----END RSA PRIVATE KEY-----",
].join("\n");

const SOPS = [
  "db:",
  "    password: ENC[AES256_GCM,data:Xq8f2A==,iv:abc=,tag:def=,type:str]",
  "sops:",
  "    kms: []",
  '    lastmodified: "2026-11-30T10:00:00Z"',
  "    mac: ENC[AES256_GCM,data:ghi=,iv:jkl=,tag:mno=,type:str]",
  "    version: 3.9.0",
].join("\n");

const REFERENCES = [
  "env:",
  "  - name: DATABASE_PASSWORD",
  "    valueFrom:",
  "      secretKeyRef:",
  "        name: leads-db",
  "        key: password",
  "  - name: API_TOKEN_FILE",
  "    value: /run/secrets/api-token",
].join("\n");

test("a private-key header is a finding at its line, and the key body adds none", () => {
  expect(
    detectDocument("certs/app.key", `name: leads\nkeys:\n${PEM}\n`),
  ).toEqual([{ path: "certs/app.key", line: 3, rule: "private-key" }]);
});

test("a SOPS document is a finding at its sops key, and each encrypted value is a finding at its line", () => {
  expect(detectDocument("config/secrets.sops.yaml", SOPS)).toEqual([
    { path: "config/secrets.sops.yaml", line: 2, rule: "sops-encrypted-value" },
    { path: "config/secrets.sops.yaml", line: 3, rule: "sops-document" },
    { path: "config/secrets.sops.yaml", line: 6, rule: "sops-encrypted-value" },
  ]);
});

test("a sops key with no mac or lastmodified beneath it is not a SOPS document", () => {
  expect(detectDocument("notes.yaml", "sops:\n  note: kept by hand\n")).toEqual(
    [],
  );
});

test("a file with only secret names and secretKeyRef references has no finding", () => {
  expect(detectDocument("deploy/app.yaml", REFERENCES)).toEqual([]);
});

test("findings come back in line order, so a SOPS document's key sorts before the values beneath it", () => {
  const lines = detectDocument("config/secrets.sops.yaml", SOPS).map(
    (finding) => finding.line,
  );
  expect(lines).toEqual([...lines].sort((a, b) => a - b));
});
