import { parse } from "yaml";
import { expect } from "vitest";
import {
  grantsOff,
  grantsOn,
  listedGrants,
  type ListedGrant,
} from "./agent-substrate-egress-grants-support.js";
import {
  approvedHosts,
  envoyConfig,
  gateway,
  hostList,
  object,
  writeEnvoyFiles,
  type Envoy,
} from "./agent-substrate-egress-support.js";
import {
  actionNames,
  chainOf,
  clusterNames,
  cleartextChain,
  cleartextEntry,
  cutProbe,
  entriesOf,
  envoyImage,
  extProc,
  grantCluster,
  grantRoutes,
  isDialedPortEntry,
  isPort80Route,
  listenerOf,
  probeFiles,
  putBack,
  routesOf,
  stateEntriesOf,
  withoutGrantAdditions,
  withNodeAddress,
  type Matcher,
  type PassthroughMatcher,
  type Verdict,
} from "./agent-substrate-egress-config-support.js";
import type { CutProbe } from "./agent-substrate-egress-probe-support.js";
import {
  connectGateway,
  exchange,
  getRequest,
  open,
} from "./agent-substrate-egress-tls-support.js";

export interface EgressFixtures {
  image: string;
  off: string;
  on: string;
  grants: ListedGrant[];
  directory: string;
}

export async function loadEgressFixtures(): Promise<EgressFixtures> {
  const image = await envoyImage();
  const off = withNodeAddress(await envoyConfig(grantsOff));
  const grants = await listedGrants();
  const on = withNodeAddress(await envoyConfig(grantsOn(grants)));
  const directory = await writeEnvoyFiles(
    (await object(`ConfigMap/${gateway}`, grantsOff)).data!,
  );
  return { image, off, on, grants, directory };
}

function expectGrantAdditions(flagOff: Envoy, flagOn: Envoy): void {
  expect(clusterNames(flagOn)).toContain(grantCluster);
  expect(clusterNames(flagOff)).not.toContain(grantCluster);

  const egressOff = chainOf(flagOff, "egress", "egress");
  const egressOn = chainOf(flagOn, "egress", "egress");
  expect(routesOf(egressOn).filter(isPort80Route)).toHaveLength(1);
  expect(routesOf(egressOff).filter(isPort80Route)).toHaveLength(0);

  expect(chainOf(flagOn, "mitm_listener", cleartextChain)).toBeDefined();
  expect(chainOf(flagOff, "mitm_listener", cleartextChain)).toBeUndefined();

  const matcherOff = listenerOf(flagOff, "mitm_listener")
    .filter_chain_matcher as Matcher;
  const matcherOn = listenerOf(flagOn, "mitm_listener")
    .filter_chain_matcher as Matcher;
  expect(
    (entriesOf(matcherOn)[cleartextEntry] as Verdict).action.name,
  ).toBe("egress_cleartext");
  expect(
    (entriesOf(matcherOff)[cleartextEntry] as Verdict).action.name,
  ).toBe("refused_not_tls");

  expect(stateEntriesOf(egressOn).filter(isDialedPortEntry)).toHaveLength(1);
  expect(stateEntriesOf(egressOff).filter(isDialedPortEntry)).toHaveLength(0);

  expect(withoutGrantAdditions(flagOn).static_resources).toStrictEqual(
    flagOff.static_resources,
  );
}

function expectPassthroughHosts(flagOn: Envoy): void {
  const matcherOn = listenerOf(flagOn, "mitm_listener")
    .filter_chain_matcher as Matcher;
  const passthrough = entriesOf(matcherOn).passthrough as PassthroughMatcher;
  const hosts = passthrough.matcher.matcher_tree.exact_match_map.map;
  const unlistedHost = "blocked.example";
  expect(Object.keys(hosts).sort()).toEqual([...approvedHosts].sort());
  expect(actionNames(hosts)).toEqual(
    Object.fromEntries(
      approvedHosts.map((host) => [host, "egress_passthrough"]),
    ),
  );
  expect(passthrough.matcher.on_no_match.action.name).toBe(
    "refused_host_not_listed",
  );
  expect(
    Object.keys(hosts),
    `${unlistedHost} is no key of the passthrough map, so it falls to the refused_host_not_listed on_no_match`,
  ).not.toContain(unlistedHost);
}

export async function expectFlagOnExceptGrantAdditions(
  grants: ListedGrant[],
): Promise<void> {
  const flagOff = parse(
    await envoyConfig([...grantsOff, ...hostList(approvedHosts)]),
  ) as Envoy;
  const flagOn = parse(
    await envoyConfig([...grantsOn(grants), ...hostList(approvedHosts)]),
  ) as Envoy;
  expectGrantAdditions(flagOff, flagOn);
  expectPassthroughHosts(flagOn);
}

export function expectCutsPutBack(rendered: string): void {
  const restored = parse(rendered) as Envoy;
  putBack(cutProbe(restored));
  expect(restored).toStrictEqual(parse(rendered));
}

export function expectCutConfig(cut: string, rendered: string): void {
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
}

export async function expectReachesProvider(
  probe: CutProbe,
  grants: ListedGrant[],
): Promise<void> {
  const [grant] = grants;
  const gatewaySocket = await connectGateway(probe.port, probe.material);
  try {
    await open(gatewaySocket, `${grant!.host}:${grant!.port}`);
    const response = await exchange(gatewaySocket, getRequest(grant!.host));
    expect(response).toMatch(/^HTTP\/1\.1 200 /);
    expect(response).toContain("\r\n\r\nmade-up provider");
  } catch (failure) {
    const message = failure instanceof Error ? failure.message : String(failure);
    const logOf = (role: string) =>
      probe.logs(role).catch((read: Error) => `could not read: ${read.message}`);
    const [originLog, envoyLog] = await Promise.all([
      logOf("origin"),
      logOf("envoy"),
    ]);
    throw new Error(
      `The probe did not reach ${grant!.host}:${grant!.port} through the grant cluster: ${message}\nThe origin log:\n${originLog}\nThe Envoy log:\n${envoyLog}`,
    );
  } finally {
    gatewaySocket.destroy();
  }
}
