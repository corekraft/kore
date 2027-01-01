import { execFile } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  grantsOn,
  type ListedGrant,
} from "./agent-substrate-egress-grants-support.js";
import {
  approvedHosts,
  containerName,
  containers,
  copyArguments,
  createArguments,
  envoyConfig,
  gateway,
  hostList,
  object,
  removeArguments,
  startArguments,
  type Container,
} from "./agent-substrate-egress-support.js";
import {
  cutConfig,
  pinnedImage,
  withNodeAddress,
} from "./agent-substrate-egress-config-support.js";

const run = promisify(execFile);
const listedHost = approvedHosts[0]!;
const publicSubnet = "203.0.113.0/24";
const originAddress = "203.0.113.8";
const originScript = `
const dgram = require("node:dgram");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const key = fs.readFileSync("/probe-origin.key");
const cert = fs.readFileSync("/probe-origin.crt");
const addresses = new Map([["${listedHost}", "${originAddress}"]]);
http.createServer((request, response) => {
  console.error("http request " + request.method + " " + request.headers.host + request.url);
  response.end("made-up provider");
}).listen(80, "0.0.0.0", () => console.error("http listening on 80"));
https.createServer({ key, cert }, (request, response) => {
  console.error("https request " + request.method + " " + request.headers.host + request.url);
  response.end("made-up origin");
}).listen(443, "0.0.0.0", () => console.error("https listening on 443"));
const dns = dgram.createSocket("udp4");
dns.on("message", (query, remote) => {
  let offset = 12;
  const labels = [];
  while (offset < query.length && query[offset] !== 0) {
    labels.push(query.toString("latin1", offset + 1, offset + 1 + query[offset]));
    offset += query[offset] + 1;
  }
  console.error("dns query " + labels.join("."));
  const end = offset + 5;
  const type = query.readUInt16BE(offset + 1);
  const address = addresses.get(labels.join(".").toLowerCase());
  const answer = address && type === 1 ? Buffer.from([0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, ...address.split(".").map(Number)]) : Buffer.alloc(0);
  const header = Buffer.from(query.subarray(0, 12));
  header.writeUInt16BE(0x8180, 2);
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(answer.length > 0 ? 1 : 0, 6);
  header.writeUInt16BE(0, 8);
  header.writeUInt16BE(0, 10);
  dns.send(Buffer.concat([header, query.subarray(12, end), answer]), remote.port, remote.address);
});
dns.bind(53);
`;

interface Validation {
  code: number | string;
  output: string;
}

export async function validate(
  image: string,
  config: string,
  directory: string,
): Promise<Validation> {
  const name = containerName();
  try {
    await run("docker", createArguments(image, config, name));
    await run("docker", copyArguments(directory, name));
    const { stdout, stderr } = await run("docker", startArguments(name), {
      maxBuffer: 1 << 24,
    });
    return { code: 0, output: `${stdout}${stderr}` };
  } catch (error) {
    const failure = error as {
      code?: number | string;
      message: string;
      stdout?: string;
      stderr?: string;
    };
    return {
      code: failure.code ?? "unknown",
      output: `${failure.message}\n${failure.stdout ?? ""}${failure.stderr ?? ""}`,
    };
  } finally {
    await run("docker", removeArguments(name)).catch(() => undefined);
  }
}

async function issueCertificates(directory: string): Promise<void> {
  const openssl = (command: string) =>
    run("openssl", command.split(" "), { cwd: directory });
  const ec = "-newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes";
  await openssl(
    `req -x509 ${ec} -keyout probe-ca.key -out probe-ca.crt -days 1 -subj /CN=probe-ca -addext basicConstraints=critical,CA:TRUE`,
  );
  const leaves: [string, string][] = [
    ["probe-gateway", "DNS:localhost,IP:127.0.0.1"],
    ["probe-actor", "URI:spiffe://kore.test/agent-substrate/probe"],
    ["probe-origin", `DNS:${listedHost}`],
  ];
  for (const [name, alternative] of leaves) {
    await writeFile(
      join(directory, `${name}.ext`),
      `subjectAltName=${alternative}\n`,
    );
    await openssl(
      `req ${ec} -keyout ${name}.key -out ${name}.csr -subj /CN=${name}`,
    );
    await openssl(
      `x509 -req -in ${name}.csr -CA probe-ca.crt -CAkey probe-ca.key -CAcreateserial -days 1 -extfile ${name}.ext -out ${name}.crt`,
    );
    await chmod(join(directory, `${name}.key`), 0o644);
  }
}

async function docker(command: string, ...extra: string[]): Promise<string> {
  const { stdout } = await run("docker", [...command.split(" "), ...extra]);
  return stdout.trim();
}

async function readLog(container: string): Promise<string> {
  const { stdout, stderr } = await run("docker", ["logs", container]);
  return `${stdout}${stderr}`;
}

export async function waitForLog(
  container: string,
  texts: string[],
): Promise<void> {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const log = await readLog(container);
    const missing = texts.filter((text) => !log.includes(text));
    if (missing.length === 0) {
      return;
    }
    if (Date.now() >= deadline) {
      const quoted = missing.map((text) => `"${text}"`).join(", ");
      throw new Error(
        `Container ${container} did not log ${quoted} within 60 seconds. Full log of ${container}:\n${log}\nRun docker logs ${container} to see what it printed.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

export class CutProbe {
  rendered = "";
  cut = "";
  port = 0;
  material = { ca: "", cert: "", key: "" };
  private base = "";
  private directory = "";

  private name(role: string): string {
    return `${this.base}-${role}`;
  }

  async logs(role: string): Promise<string> {
    return readLog(this.name(role));
  }

  private copy(file: string, role: string, target: string): Promise<string> {
    return docker(
      `cp ${join(this.directory, file)} ${this.name(role)}:${target}`,
    );
  }

  async start(grants: ListedGrant[]): Promise<void> {
    const probeValues = [...grantsOn(grants), ...hostList(approvedHosts)];
    this.rendered = withNodeAddress(await envoyConfig(probeValues));
    this.cut = cutConfig(this.rendered);
    const envoy = (await containers(probeValues)).find(
      (container) => container.name === "envoy",
    )!;
    this.base = containerName();
    this.directory = await mkdtemp(
      join(tmpdir(), "agent-substrate-egress-probe-"),
    );
    await this.writeFiles(probeValues);
    await this.startOrigin(grants[0]!);
    await this.startEnvoy(envoy, grants[0]!);
  }

  private async writeFiles(probeValues: string[]): Promise<void> {
    await issueCertificates(this.directory);
    const sdsFiles = (await object(`ConfigMap/${gateway}`, probeValues)).data!;
    await Promise.all(
      Object.entries(sdsFiles).map(([file, content]) =>
        writeFile(join(this.directory, file), content),
      ),
    );
    const read = (file: string) =>
      readFile(join(this.directory, file), "utf8");
    this.material = {
      ca: await read("probe-ca.crt"),
      cert: await read("probe-actor.crt"),
      key: await read("probe-actor.key"),
    };
  }

  private async startOrigin(grant: ListedGrant): Promise<void> {
    const node = await pinnedImage("backstage-build");
    const grantSubnet = `${grant.address.split(".").slice(0, 3).join(".")}.0/24`;
    await docker(`network create --subnet ${grantSubnet} ${this.name("grant")}`);
    await docker(
      `network create --subnet ${publicSubnet} ${this.name("public")}`,
    );
    await docker(
      `create --name ${this.name("origin")} --network ${this.name("grant")} --ip ${grant.address} ${node} node -e`,
      originScript,
    );
    await docker(
      `network connect --ip ${originAddress} ${this.name("public")} ${this.name("origin")}`,
    );
    await this.copy("probe-origin.crt", "origin", "/probe-origin.crt");
    await this.copy("probe-origin.key", "origin", "/probe-origin.key");
    await docker(`start ${this.name("origin")}`);
    await waitForLog(this.name("origin"), [
      "http listening on 80",
      "https listening on 443",
    ]);
  }

  private async startEnvoy(envoy: Container, grant: ListedGrant): Promise<void> {
    const args = [...envoy.args!];
    args[args.indexOf("--config-yaml") + 1] = this.cut;
    await docker(
      `create --name ${this.name("envoy")} --network ${this.name("grant")} --dns ${grant.address} --add-host ${listedHost}:${originAddress} --publish 127.0.0.1::443 ${envoy.image}`,
      ...args,
    );
    await docker(`network connect ${this.name("public")} ${this.name("envoy")}`);
    await docker(`cp ${this.directory}/. ${this.name("envoy")}:/etc/envoy/`);
    await docker(`start ${this.name("envoy")}`);
    await waitForLog(this.name("envoy"), ["starting main dispatch loop"]);
    this.port = Number(
      (await docker(`port ${this.name("envoy")} 443/tcp`)).split(":").pop(),
    );
  }

  async stop(): Promise<void> {
    if (this.base) {
      for (const role of ["envoy", "origin"]) {
        await docker(`rm -f ${this.name(role)}`).catch(() => undefined);
      }
      for (const role of ["grant", "public"]) {
        await docker(`network rm ${this.name(role)}`).catch(() => undefined);
      }
    }
    if (this.directory) {
      await rm(this.directory, { recursive: true, force: true });
    }
  }
}
