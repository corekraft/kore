import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { run } from "./agent-substrate-store-support.js";

export const host = "postgres.ate-system.svc";
export const users = ["substrate_owner_user", "substrate_readwrite_user"];

async function openssl(dir: string, ...args: string[]) {
  await run("openssl", args, { cwd: dir });
}

export async function certificates(dir: string) {
  const key = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256"];
  for (const ca of ["ca", "other-ca"]) {
    await openssl(
      dir,
      "req",
      "-x509",
      ...key,
      "-nodes",
      "-subj",
      `/CN=${ca}`,
      "-days",
      "1",
      "-keyout",
      `${ca}.key`,
      "-out",
      `${ca}.pem`,
    );
  }
  await writeFile(join(dir, "san"), `subjectAltName=DNS:${host}\n`);
  const leaves = [
    [host, "ca"],
    ...[...users, "postgres"].map((name) => [name, "ca"]),
    ["stranger", "other-ca"],
  ];
  for (const [name, ca] of leaves as [string, string][]) {
    const subject = name === "stranger" ? users[1]! : name;
    await openssl(
      dir,
      "req",
      ...key,
      "-nodes",
      "-subj",
      `/CN=${subject}`,
      "-keyout",
      `${name}.key`,
      "-out",
      `${name}.csr`,
    );
    await openssl(
      dir,
      "x509",
      "-req",
      "-in",
      `${name}.csr`,
      "-days",
      "1",
      "-CA",
      `${ca}.pem`,
      "-CAkey",
      `${ca}.key`,
      "-CAcreateserial",
      "-extfile",
      "san",
      "-out",
      `${name}.pem`,
    );
  }
}

export async function fill(
  database: { id: string; dir: string },
  image: string,
) {
  const script = [
    "set -eu",
    `cat /in/${host}.pem /in/${host}.key > /server/credential-bundle.pem`,
    "cp /in/ca.pem /server/trust-bundle.pem",
    "cp /in/ca.pem /ca/trust-bundle.pem",
    "chown 0:70 /server/* && chmod 0640 /server/*",
    `for n in ${[...users, "postgres", "stranger"].join(" ")}; do cat /in/$n.pem /in/$n.key > /clients/$n.pem; done`,
    "cp /in/ca.pem /clients/ca.pem && chmod 0600 /clients/*",
    "chown 0:70 /socket && chmod 2775 /socket",
  ].join("\n");
  await run("docker", [
    "run",
    "--rm",
    "-v",
    `${database.dir}:/in:ro`,
    ...["server", "ca", "clients", "socket"].flatMap((volume) => [
      "-v",
      `${database.id}-${volume}:/${volume}`,
    ]),
    "--entrypoint",
    "sh",
    image,
    "-c",
    script,
  ]);
}
