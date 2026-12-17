import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

const run = promisify(execFile);
const flag = "acme-one-certificate";
const chartPath = "infra/charts/platform-public-certificate";
const certificateChartPath = "infra/charts/platform-certificate";
const zone = "example.com";
const suborgs = ["shop", "pay"];
const foreignNames = ["app.example.net", "api.example.org"];
const issuer = "letsencrypt-production";

type Options = {
  on?: boolean;
  issuer?: string;
  suborgNames?: string[];
  foreign?: string[];
};

async function renderCertificate(options: Options = {}): Promise<string> {
  const { stdout } = await run("helm", [
    "template",
    "kore-public-certificate",
    join(await findRoot(), chartPath),
    "--set-json",
    `features=${JSON.stringify({ [flag]: options.on ?? false })}`,
    "--set-string",
    `zone=${zone}`,
    "--set-string",
    `issuer=${options.issuer ?? issuer}`,
    "--set-json",
    `suborgs=${JSON.stringify(options.suborgNames ?? suborgs)}`,
    "--set-json",
    `foreignNames=${JSON.stringify(options.foreign ?? foreignNames)}`,
  ]);
  return stdout;
}

function certificatesOf(rendered: string): string[] {
  return rendered
    .split(/^---$/m)
    .filter((document) => /^kind: Certificate$/m.test(document));
}

async function oneCertificate(options?: Options): Promise<string> {
  const certificates = certificatesOf(await renderCertificate(options));
  expect(certificates).toHaveLength(1);
  return certificates[0] ?? "";
}

function captures(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

function dnsNamesOf(certificate: string): string[] {
  const block = /dnsNames:\n((?:\s+- .*\n?)+)/.exec(certificate)?.[1] ?? "";
  return captures(block, /- "([^"]+)"/g);
}

async function dnsZonesOfClusterIssuers(): Promise<string[]> {
  const { stdout } = await run("helm", [
    "template",
    "kore-local-tls",
    join(await findRoot(), certificateChartPath),
    "--set-json",
    'features={"acme-dns01":true,"acme-issuers":false}',
    "--set-string",
    "gateway.hostname=gateway.example.com",
    "--set-string",
    `acmeDns01.zone=${zone}`,
    "--set-json",
    `acmeDns01.suborgs=${JSON.stringify(suborgs)}`,
  ]);
  return captures(stdout, /dnsZones:\n\s+- "([^"]+)"/g);
}

test("with acme-one-certificate off, no Certificate renders, even with every name and an issuer handed in", async () => {
  expect(certificatesOf(await renderCertificate({ on: false }))).toEqual([]);
});

test("with acme-one-certificate on, one Certificate named kore-public-names renders, holding a wildcard for each suborg and then each foreign name", async () => {
  const certificate = await oneCertificate({ on: true });
  expect(certificate).toMatch(/^ {2}name: kore-public-names$/m);
  expect(dnsNamesOf(certificate)).toEqual([
    "*.shop.example.com",
    "*.pay.example.com",
    "app.example.net",
    "api.example.org",
  ]);
});

test("the Certificate orders from the issuer the environment hands in", async () => {
  const certificate = await oneCertificate({ on: true });
  expect(certificate).toMatch(
    /issuerRef:\n\s+kind: ClusterIssuer\n\s+name: letsencrypt-production$/m,
  );
});

test("the Certificate carries the HTTP-01 label while it holds foreign names, so each foreign name takes the HTTP-01 solver", async () => {
  const certificate = await oneCertificate({ on: true });
  expect(certificate).toMatch(
    /^ {2}labels:\n {4}platform\.kore\.dev\/acme-challenge: "http01"$/m,
  );
});

test("the Certificate carries no HTTP-01 label when no foreign name is handed in", async () => {
  const certificate = await oneCertificate({ on: true, foreign: [] });
  expect(certificate).not.toMatch(/^ {2}labels:/m);
  expect(dnsNamesOf(certificate)).toEqual([
    "*.shop.example.com",
    "*.pay.example.com",
  ]);
});

test("the render refuses with no issuer handed in, naming the value to set", async () => {
  await expect(renderCertificate({ on: true, issuer: "" })).rejects.toThrow(
    /set issuer, the ClusterIssuer the Certificate orders from/,
  );
});

test("the render refuses with neither a suborg nor a foreign name handed in, naming both values", async () => {
  await expect(
    renderCertificate({ on: true, suborgNames: [], foreign: [] }),
  ).rejects.toThrow(/set suborgs or foreignNames/);
});

test("no foreign name sits inside a DNS-01 zone the cluster issuers select, so each foreign name takes the HTTP-01 solver", async () => {
  const zones = await dnsZonesOfClusterIssuers();
  expect(zones.length).toBeGreaterThan(0);
  const inside = foreignNames.filter((name) =>
    zones.some((dnsZone) => name === dnsZone || name.endsWith(`.${dnsZone}`)),
  );
  expect(inside).toEqual([]);
});

test.skip("acme-one-certificate is declared in the flag manifest and off in every overlay, once [Capability request: declare the flag acme-one-certificate, off in every overlay](https://github.com/corekraft/kore/issues/6434) is merged", async () => {
  for (const name of ["local", "vps", "nonprod", "prod"]) {
    const repository = await loadRepository(name);
    expect(repository.flags.flags.map((entry) => entry.name)).toContain(flag);
    expect(repository.environment.features?.[flag], name).toBe(false);
  }
});
