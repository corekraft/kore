import { execFile } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import { promisify } from "node:util";
import {
  connect as connectTls,
  type ConnectionOptions,
  type TLSSocket,
} from "node:tls";
import { parse } from "yaml";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  grantsOff,
  grantsOn,
  listedGrants,
  root,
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
  writeEnvoyFiles,
  type Envoy,
  type FilterChain,
  type Listener,
  type TypedFilter,
} from "./agent-substrate-egress-support.js";

const run = promisify(execFile);
const nodeAddress = "203.0.113.7";
const listedHost = approvedHosts[0]!;
const otherHost = "other-target.example";
const publicSubnet = "203.0.113.0/24";
const originAddress = "203.0.113.8";
const otherAddress = "203.0.113.9";
const extProc = "envoy.filters.http.ext_proc";
const probeFiles = {
  serverCertificate: "/etc/envoy/probe-gateway.crt",
  serverKey: "/etc/envoy/probe-gateway.key",
  clientCa: "/etc/envoy/probe-ca.crt",
};
const originScript = `
const dgram = require("node:dgram");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const key = fs.readFileSync("/probe-origin.key");
const cert = fs.readFileSync("/probe-origin.crt");
const addresses = new Map([["${listedHost}", "${originAddress}"], ["${otherHost}", "${otherAddress}"]]);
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
const otherScript = `require("node:net").createServer((socket) => { console.log("connection"); socket.destroy(); }).listen(443, "0.0.0.0");`;

interface Validation {
  code: number | string;
  output: string;
}

interface Material {
  ca: string;
  cert: string;
  key: string;
}

type Undo = () => void;

interface VirtualHost {
  name: string;
  routes: { match: { dynamic_metadata?: unknown } }[];
}

function withNodeAddress(config: string): string {
  return config.replaceAll("$(NODE_IP)", nodeAddress);
}

async function envoyImage(): Promise<string> {
  const envoy = (await containers(grantsOff)).find(
    ({ name }) => name === "envoy",
  );
  return envoy!.image;
}

async function pinnedImage(name: string): Promise<string> {
  const { images } = parse(
    await readFile(join(root, "infra/catalog/versions.yaml"), "utf8"),
  ) as { images: Record<string, string> };
  return images[name]!;
}

async function validate(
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

function listenerOf(envoy: Envoy, listener: string): Listener {
  return envoy.static_resources.listeners.find(
    ({ name }) => name === listener,
  )!;
}

function chainOf(envoy: Envoy, listener: string, chain: string): FilterChain {
  return listenerOf(envoy, listener).filter_chains.find(
    ({ name }) => name === chain,
  )!;
}

interface Matcher {
  matcher_tree: { exact_match_map: { map: Record<string, unknown> } };
}

interface Header {
  name: string;
  string_match?: { suffix?: string };
}

interface Route {
  match: { headers?: Header[] };
}

interface StateEntry {
  format_string?: { text_format_source?: { inline_string?: string } };
}

interface ConnectionManager {
  route_config: { virtual_hosts: { routes: Route[] }[] };
  http_filters: { typed_config: { on_request_headers?: StateEntry[] } }[];
}

function managerOf(chain: FilterChain): ConnectionManager {
  return chain.filters[0]!.typed_config as unknown as ConnectionManager;
}

function routesOf(chain: FilterChain): Route[] {
  return managerOf(chain).route_config.virtual_hosts.flatMap(
    ({ routes }) => routes,
  );
}

function stateEntriesOf(chain: FilterChain): StateEntry[] {
  return managerOf(chain).http_filters.flatMap(
    ({ typed_config }) => typed_config.on_request_headers ?? [],
  );
}

function isPort80Route({ match }: Route): boolean {
  return (
    match.headers?.some(
      ({ name, string_match }) =>
        name === ":authority" && string_match?.suffix === ":80",
    ) ?? false
  );
}

function isDialedPortEntry({ format_string }: StateEntry): boolean {
  return (
    format_string?.text_format_source?.inline_string ===
    "%DYNAMIC_METADATA(dev.ate.egress:dialed_port)%"
  );
}

function withoutPort80AndDialedPort(chain: FilterChain): FilterChain {
  const copy = structuredClone(chain);
  const manager = managerOf(copy);
  for (const host of manager.route_config.virtual_hosts) {
    host.routes = host.routes.filter((route) => !isPort80Route(route));
  }
  for (const filter of manager.http_filters) {
    if (filter.typed_config.on_request_headers) {
      filter.typed_config.on_request_headers =
        filter.typed_config.on_request_headers.filter(
          (entry) => !isDialedPortEntry(entry),
        );
    }
  }
  return copy;
}

function withoutEntries(matcher: Matcher, names: string[]): Matcher {
  const copy = structuredClone(matcher);
  for (const name of names) {
    delete copy.matcher_tree.exact_match_map.map[name];
  }
  return copy;
}

function entriesOf(matcher: Matcher): Record<string, unknown> {
  return matcher.matcher_tree.exact_match_map.map;
}

function addedTo(before: string[], after: string[]): string[] {
  return after.filter((name) => !before.includes(name));
}

function clusterNames(envoy: Envoy): string[] {
  return envoy.static_resources.clusters.map(({ name }) => name);
}

function listenerFilters(envoy: Envoy) {
  return envoy.static_resources.listeners.map(({ name, listener_filters }) => ({
    name,
    listener_filters,
  }));
}

function grantRoutes(envoy: Envoy): VirtualHost[] {
  const { route_config } = chainOf(envoy, "mitm_listener", "egress_cleartext")
    .filters[0]!.typed_config as unknown as {
    route_config: { virtual_hosts: VirtualHost[] };
  };
  return route_config.virtual_hosts.filter(({ name }) =>
    name.startsWith("grant-"),
  );
}

function httpFilterLists(node: unknown): TypedFilter[][] {
  if (typeof node !== "object" || node === null) {
    return [];
  }
  return Object.entries(node).flatMap(([key, value]) => [
    ...(key === "http_filters" && Array.isArray(value)
      ? [value as TypedFilter[]]
      : []),
    ...httpFilterLists(value),
  ]);
}

function cutExtProc(envoy: Envoy): Undo[] {
  return httpFilterLists(envoy).flatMap((filters) =>
    filters
      .flatMap((filter, index) => (filter.name === extProc ? [index] : []))
      .reverse()
      .map((index) => {
        const [removed] = filters.splice(index, 1);
        return () => {
          filters.splice(index, 0, removed!);
        };
      }),
  );
}

function cutGrantMetadata(envoy: Envoy): Undo[] {
  return grantRoutes(envoy).map(({ routes: [route] }) => {
    const { match } = route!;
    const metadata = match.dynamic_metadata;
    delete match.dynamic_metadata;
    return () => {
      match.dynamic_metadata = metadata;
    };
  });
}

function cutSockets(envoy: Envoy): Undo[] {
  const { typed_config } = chainOf(envoy, "egress", "egress")
    .transport_socket as {
    typed_config: { common_tls_context: Record<string, unknown> };
  };
  const context = typed_config.common_tls_context;
  const { tls_certificate_sds_secret_configs: serving } = context;
  const { validation_context_sds_secret_config: validation } = context;
  delete context.tls_certificate_sds_secret_configs;
  delete context.validation_context_sds_secret_config;
  context.tls_certificates = [
    {
      certificate_chain: { filename: probeFiles.serverCertificate },
      private_key: { filename: probeFiles.serverKey },
    },
  ];
  context.validation_context = {
    trusted_ca: { filename: probeFiles.clientCa },
  };
  return [
    () => {
      delete context.tls_certificates;
      delete context.validation_context;
      Object.assign(context, {
        tls_certificate_sds_secret_configs: serving,
        validation_context_sds_secret_config: validation,
      });
    },
  ];
}

function cutProbe(envoy: Envoy): Undo[] {
  return [
    ...cutExtProc(envoy),
    ...cutGrantMetadata(envoy),
    ...cutSockets(envoy),
  ];
}

function putBack(undos: Undo[]): void {
  for (const undo of [...undos].reverse()) {
    undo();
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

function secure(options: ConnectionOptions): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket = connectTls(options);
    socket.once("secureConnect", () => resolve(socket));
    socket.on("error", reject);
    socket.once("close", () =>
      reject(new Error("the connection closed before the TLS handshake")),
    );
  });
}

async function connectGateway(
  port: number,
  material: Material,
): Promise<TLSSocket> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await secure({
        host: "127.0.0.1",
        port,
        servername: "localhost",
        ca: material.ca,
        cert: material.cert,
        key: material.key,
      });
    } catch (error) {
      if (attempt === 60) {
        throw error;
      }
      await new Promise((done) => setTimeout(done, 1000));
    }
  }
}

function readHead(socket: Duplex): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = "";
    const onData = (chunk: Buffer) => {
      received += chunk.toString("latin1");
      const end = received.indexOf("\r\n\r\n");
      if (end !== -1) {
        socket.off("data", onData);
        resolve(received.slice(0, end));
      }
    };
    socket.on("data", onData);
    socket.on("error", reject);
    socket.on("close", () =>
      reject(new Error("the tunnel closed before its response head")),
    );
  });
}

function exchange(socket: Duplex, text: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = "";
    socket.on("data", (chunk: Buffer) => {
      received += chunk.toString("latin1");
    });
    socket.on("end", () => resolve(received));
    socket.on("close", () => resolve(received));
    socket.on("error", reject);
    socket.write(text);
  });
}

async function open(
  gatewaySocket: TLSSocket,
  authority: string,
): Promise<void> {
  gatewaySocket.write(
    `CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`,
  );
  const status = (await readHead(gatewaySocket)).split("\r\n")[0]!;
  if (!status.startsWith("HTTP/1.1 200")) {
    throw new Error(`the gateway answered ${status} to CONNECT ${authority}`);
  }
}

function getRequest(host: string): string {
  return `GET / HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`;
}

describe.runIf(process.env["KORE_CHECK_SUBSTRATE_EGRESS"] === "1")(
  "the egress config of Agent Substrate, as the pinned Envoy validates it",
  () => {
    let image = "";
    let off = "";
    let on = "";
    let grants: ListedGrant[] = [];
    let directory = "";

    beforeAll(async () => {
      image = await envoyImage();
      off = withNodeAddress(await envoyConfig(grantsOff));
      grants = await listedGrants();
      on = withNodeAddress(await envoyConfig(grantsOn(grants)));
      directory = await writeEnvoyFiles(
        (await object(`ConfigMap/${gateway}`, grantsOff)).data!,
      );
    }, 300_000);

    afterAll(async () => {
      if (directory) {
        await rm(directory, { recursive: true, force: true });
      }
    });

    test("the config rendered with agent-runtime-grants on holds the listed grant and its address", () => {
      expect(grants).toHaveLength(1);
      expect(on).toContain(`"address":"${grants[0]!.address}"`);
      expect(off).not.toContain(`"address":"${grants[0]!.address}"`);
    });

    test("the pinned Envoy validates the config rendered with agent-runtime-grants off", async () => {
      const checked = await validate(image, off, directory);
      expect(checked.code, checked.output).toBe(0);
    }, 600_000);

    test("the pinned Envoy validates the config rendered with agent-runtime-grants on and one grant", async () => {
      const checked = await validate(image, on, directory);
      expect(checked.code, checked.output).toBe(0);
    }, 600_000);

    test("the flag-on config leaves every listener filter, chain, matcher and cluster for listed hosts on 443 equal, except the named grant cluster and grant route", async () => {
      const flagOff = parse(
        await envoyConfig([...grantsOff, ...hostList(approvedHosts)]),
      ) as Envoy;
      const flagOn = parse(
        await envoyConfig([...grantsOn(grants), ...hostList(approvedHosts)]),
      ) as Envoy;

      expect(listenerFilters(flagOn)).toEqual(listenerFilters(flagOff));

      const chainsOff = listenerOf(flagOff, "mitm_listener").filter_chains;
      for (const { name } of chainsOff) {
        expect(chainOf(flagOn, "mitm_listener", name)).toEqual(
          chainOf(flagOff, "mitm_listener", name),
        );
      }
      expect(
        addedTo(
          chainsOff.map(({ name }) => name),
          listenerOf(flagOn, "mitm_listener").filter_chains.map(
            ({ name }) => name,
          ),
        ),
      ).toEqual(["egress_cleartext"]);

      const matcherOff = listenerOf(flagOff, "mitm_listener")
        .filter_chain_matcher as Matcher;
      const matcherOn = listenerOf(flagOn, "mitm_listener")
        .filter_chain_matcher as Matcher;
      expect(entriesOf(matcherOn).passthrough).toEqual(
        entriesOf(matcherOff).passthrough,
      );
      expect(withoutEntries(matcherOn, ["passthrough", "cleartext"])).toEqual(
        withoutEntries(matcherOff, ["passthrough", "cleartext"]),
      );

      const cluster = "egress_forward_proxy_passthrough";
      expect(
        flagOn.static_resources.clusters.find(({ name }) => name === cluster),
      ).toEqual(
        flagOff.static_resources.clusters.find(({ name }) => name === cluster),
      );
      expect(addedTo(clusterNames(flagOff), clusterNames(flagOn))).toEqual([
        "egress_grant_0",
      ]);

      const egressOff = chainOf(flagOff, "egress", "egress");
      const egressOn = chainOf(flagOn, "egress", "egress");
      expect(routesOf(egressOn).filter(isPort80Route)).toHaveLength(1);
      expect(routesOf(egressOff).filter(isPort80Route)).toHaveLength(0);
      expect(stateEntriesOf(egressOn).filter(isDialedPortEntry)).toHaveLength(
        1,
      );
      expect(stateEntriesOf(egressOff).filter(isDialedPortEntry)).toHaveLength(
        0,
      );
      expect(withoutPort80AndDialedPort(egressOn)).toEqual(egressOff);
    }, 120_000);

    describe("the flag-on config with named cuts, run in the pinned Envoy", () => {
      let rendered = "";
      let cut = "";
      let base = "";
      let probeDirectory = "";
      let port = 0;
      let material: Material = { ca: "", cert: "", key: "" };

      const name = (role: string) => `${base}-${role}`;
      const copy = (file: string, container: string, target: string) =>
        docker(`cp ${join(probeDirectory, file)} ${container}:${target}`);

      beforeAll(async () => {
        const probeValues = [...grantsOn(grants), ...hostList(approvedHosts)];
        const [grant] = grants;
        rendered = withNodeAddress(await envoyConfig(probeValues));
        const cutEnvoy = parse(rendered) as Envoy;
        cutProbe(cutEnvoy);
        cut = JSON.stringify(cutEnvoy);
        const envoy = (await containers(probeValues)).find(
          (container) => container.name === "envoy",
        )!;
        base = containerName();
        probeDirectory = await mkdtemp(
          join(tmpdir(), "agent-substrate-egress-probe-"),
        );
        await issueCertificates(probeDirectory);
        const sdsFiles = (await object(`ConfigMap/${gateway}`, probeValues))
          .data!;
        await Promise.all(
          Object.entries(sdsFiles).map(([file, content]) =>
            writeFile(join(probeDirectory, file), content),
          ),
        );
        const read = (file: string) =>
          readFile(join(probeDirectory, file), "utf8");
        material = {
          ca: await read("probe-ca.crt"),
          cert: await read("probe-actor.crt"),
          key: await read("probe-actor.key"),
        };
        const node = await pinnedImage("backstage-build");
        const grantSubnet = `${grant!.address.split(".").slice(0, 3).join(".")}.0/24`;

        await docker(`network create --subnet ${grantSubnet} ${name("grant")}`);
        await docker(
          `network create --subnet ${publicSubnet} ${name("public")}`,
        );
        await docker(
          `create --name ${name("origin")} --network ${name("grant")} --ip ${grant!.address} ${node} node -e`,
          originScript,
        );
        await docker(
          `network connect --ip ${originAddress} ${name("public")} ${name("origin")}`,
        );
        await copy("probe-origin.crt", name("origin"), "/probe-origin.crt");
        await copy("probe-origin.key", name("origin"), "/probe-origin.key");
        await docker(`start ${name("origin")}`);
        await docker(
          `create --name ${name("other")} --network ${name("public")} --ip ${otherAddress} ${node} node -e`,
          otherScript,
        );
        await docker(`start ${name("other")}`);

        const args = [...envoy.args!];
        args[args.indexOf("--config-yaml") + 1] = cut;
        await docker(
          `create --name ${name("envoy")} --network ${name("grant")} --dns ${grant!.address} --add-host ${listedHost}:${originAddress} --add-host ${otherHost}:${otherAddress} --publish 127.0.0.1::443 ${envoy.image}`,
          ...args,
        );
        await docker(`network connect ${name("public")} ${name("envoy")}`);
        await docker(`cp ${probeDirectory}/. ${name("envoy")}:/etc/envoy/`);
        await docker(`start ${name("envoy")}`);
        port = Number(
          (await docker(`port ${name("envoy")} 443/tcp`)).split(":").pop(),
        );
      }, 600_000);

      afterAll(async () => {
        if (base) {
          for (const role of ["envoy", "origin", "other"]) {
            await docker(`rm -f ${name(role)}`).catch(() => undefined);
          }
          for (const role of ["grant", "public"]) {
            await docker(`network rm ${name(role)}`).catch(() => undefined);
          }
        }
        if (probeDirectory) {
          await rm(probeDirectory, { recursive: true, force: true });
        }
      });

      test("putting the cuts back gives exactly the rendered flag-on config", () => {
        const restored = parse(rendered) as Envoy;
        putBack(cutProbe(restored));
        expect(restored).toStrictEqual(parse(rendered));
      });

      test("the cut config holds no ext_proc filter, no grant metadata match and no SDS socket, but the test certificate files", () => {
        expect(cut).not.toContain(extProc);
        expect(cut).not.toContain("tls_certificate_sds_secret_configs");
        expect(cut).not.toContain("validation_context_sds_secret_config");
        expect(cut).toContain(probeFiles.serverCertificate);
        expect(cut).toContain(probeFiles.clientCa);
        const metadataOf = (text: string) =>
          grantRoutes(parse(text) as Envoy).map(
            ({ routes: [route] }) => route!.match.dynamic_metadata,
          );
        expect(metadataOf(rendered)).toEqual([expect.anything()]);
        expect(metadataOf(cut)).toEqual([undefined]);
      });

      test("reaches the made-up provider on the grant host through the grant cluster", async () => {
        const [grant] = grants;
        const gatewaySocket = await connectGateway(port, material);
        try {
          await open(gatewaySocket, `${grant!.host}:${grant!.port}`);
          const response = await exchange(
            gatewaySocket,
            getRequest(grant!.host),
          );
          expect(response).toMatch(/^HTTP\/1\.1 200 /);
          expect(response).toContain("\r\n\r\nmade-up provider");
        } finally {
          gatewaySocket.destroy();
        }
      }, 600_000);

      test("refuses another host: no TLS handshake completes through its tunnel, and its made-up target gets no connection", async () => {
        const gatewaySocket = await connectGateway(port, material);
        try {
          await expect(
            open(gatewaySocket, `${otherHost}:443`).then(() =>
              secure({
                socket: gatewaySocket,
                servername: otherHost,
                ca: material.ca,
              }),
            ),
          ).rejects.toThrow();
        } finally {
          gatewaySocket.destroy();
        }
        const { stdout, stderr } = await run("docker", ["logs", name("other")]);
        expect(`${stdout}${stderr}`).not.toContain("connection");
      }, 600_000);
    });
  },
);
