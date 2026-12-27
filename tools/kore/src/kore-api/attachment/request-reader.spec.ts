import { expect, test, vi } from "vitest";
import type { ProductDeclaration } from "./model.js";
import {
  ServiceRecordRequestReader,
  type ServiceFiles,
} from "./request-reader.js";

const undercurrent: ProductDeclaration = {
  product: "undercurrent",
  intake: "pushed",
  kinds: ["service", "agent"],
};
const telemetry: ProductDeclaration = {
  product: "telemetry",
  intake: "rendered",
  kinds: ["service"],
};
const flags: ProductDeclaration = {
  product: "flags",
  intake: "pushed",
  kinds: ["service"],
};
const agentLedger: ProductDeclaration = {
  product: "agent-ledger",
  intake: "pushed",
  kinds: ["agent"],
};

const leadsRecord = JSON.stringify({
  apiVersion: "platform.kore.dev/v1alpha1",
  kind: "Service",
  metadata: { name: "leads" },
  spec: { environments: ["nonprod", "prod"] },
});

const leadsBlockRecord = `apiVersion: platform.kore.dev/v1alpha1
kind: Service
metadata:
  name: leads
spec:
  environments:
    - nonprod
    - prod
`;

function serviceFiles(record: string | undefined, hasFlags: boolean) {
  return {
    read: vi.fn<ServiceFiles["read"]>(async () => record),
    hasFlagsFile: vi.fn<ServiceFiles["hasFlagsFile"]>(async () => hasFlags),
  } satisfies ServiceFiles;
}

test("makes one request for each product that accepts the service kind and each environment", async () => {
  const reader = new ServiceRecordRequestReader(
    [undercurrent, telemetry, flags],
    serviceFiles(leadsRecord, true),
  );
  expect(await reader.read("leads")).toEqual([
    {
      member: "leads",
      memberKind: "service",
      environment: "nonprod",
      product: "undercurrent",
    },
    {
      member: "leads",
      memberKind: "service",
      environment: "prod",
      product: "undercurrent",
    },
    {
      member: "leads",
      memberKind: "service",
      environment: "nonprod",
      product: "telemetry",
    },
    {
      member: "leads",
      memberKind: "service",
      environment: "prod",
      product: "telemetry",
    },
    {
      member: "leads",
      memberKind: "service",
      environment: "nonprod",
      product: "flags",
    },
    {
      member: "leads",
      memberKind: "service",
      environment: "prod",
      product: "flags",
    },
  ]);
});

test("makes no request for the flags product when the service has no flags.yaml", async () => {
  const reader = new ServiceRecordRequestReader(
    [undercurrent, telemetry, flags],
    serviceFiles(leadsRecord, false),
  );
  const requests = await reader.read("leads");
  expect(requests.map((request) => request.product)).toEqual([
    "undercurrent",
    "undercurrent",
    "telemetry",
    "telemetry",
  ]);
});

test("makes no request for a product that does not accept the service kind", async () => {
  const reader = new ServiceRecordRequestReader(
    [undercurrent, agentLedger],
    serviceFiles(leadsRecord, true),
  );
  const requests = await reader.read("leads");
  expect(requests.map((request) => request.product)).toEqual([
    "undercurrent",
    "undercurrent",
  ]);
});

test("makes no request when the record names no environment", async () => {
  const record = JSON.stringify({ metadata: { name: "leads" }, spec: {} });
  const reader = new ServiceRecordRequestReader(
    [undercurrent],
    serviceFiles(record, false),
  );
  expect(await reader.read("leads")).toEqual([]);
});

test("refuses spec.environments that is not a list of names, and the error shows the list shape", async () => {
  const record = JSON.stringify({
    metadata: { name: "leads" },
    spec: { environments: "prod" },
  });
  const reader = new ServiceRecordRequestReader(
    [undercurrent],
    serviceFiles(record, false),
  );
  await expect(reader.read("leads")).rejects.toThrow(
    'spec.environments in infra/services/leads.yaml must be a list of environment names, such as ["nonprod", "prod"].',
  );
});

test("reads the service record from infra/services/<name>.yaml", async () => {
  const files = serviceFiles(leadsRecord, false);
  const reader = new ServiceRecordRequestReader([undercurrent], files);
  await reader.read("leads");
  expect(files.read).toHaveBeenCalledWith("infra/services/leads.yaml");
});

test("refuses a name with no service record, and the error says where to write it", async () => {
  const reader = new ServiceRecordRequestReader(
    [undercurrent],
    serviceFiles(undefined, false),
  );
  await expect(reader.read("leads")).rejects.toThrow(
    "No service record at infra/services/leads.yaml. Write the record at that path, or check the name you passed to read.",
  );
});

test("gives a record in block style the same requests as the same record in JSON", async () => {
  const fromBlock = await new ServiceRecordRequestReader(
    [undercurrent, telemetry],
    serviceFiles(leadsBlockRecord, false),
  ).read("leads");
  const fromJson = await new ServiceRecordRequestReader(
    [undercurrent, telemetry],
    serviceFiles(leadsRecord, false),
  ).read("leads");
  expect(fromBlock).toStrictEqual(fromJson);
});

test("refuses a record with a syntax fault, and the error names the file and the fault", async () => {
  const reader = new ServiceRecordRequestReader(
    [undercurrent],
    serviceFiles("metadata: [\n", false),
  );
  await expect(reader.read("leads")).rejects.toThrow(
    /^infra\/services\/leads\.yaml: a registration must be valid YAML, in block or flow style: .*line \d+/,
  );
});

test("refuses a record with no metadata.name, and the error says which field to set", async () => {
  const record = JSON.stringify({ spec: { environments: ["prod"] } });
  const reader = new ServiceRecordRequestReader(
    [undercurrent],
    serviceFiles(record, false),
  );
  await expect(reader.read("leads")).rejects.toThrow(
    "The service record at infra/services/leads.yaml has no metadata.name. Set metadata.name to the service name.",
  );
});

test("gives each request the domain that the record names", async () => {
  const record = JSON.stringify({
    metadata: { name: "leads" },
    spec: { environments: ["prod"], domain: "undercurrent" },
  });
  const reader = new ServiceRecordRequestReader(
    [undercurrent],
    serviceFiles(record, false),
  );
  expect(await reader.read("leads")).toStrictEqual([
    {
      member: "leads",
      memberKind: "service",
      environment: "prod",
      product: "undercurrent",
      domain: "undercurrent",
    },
  ]);
});

test("leaves the domain off each request when the record names no domain", async () => {
  const reader = new ServiceRecordRequestReader(
    [undercurrent],
    serviceFiles(leadsRecord, false),
  );
  expect(await reader.read("leads")).toStrictEqual([
    {
      member: "leads",
      memberKind: "service",
      environment: "nonprod",
      product: "undercurrent",
    },
    {
      member: "leads",
      memberKind: "service",
      environment: "prod",
      product: "undercurrent",
    },
  ]);
});

test("refuses a spec.domain that is not text, and the error shows a domain slug", async () => {
  const record = JSON.stringify({
    metadata: { name: "leads" },
    spec: { environments: ["prod"], domain: 3 },
  });
  const reader = new ServiceRecordRequestReader(
    [undercurrent],
    serviceFiles(record, false),
  );
  await expect(reader.read("leads")).rejects.toThrow(
    "The service record at infra/services/leads.yaml has a spec.domain that is not text. Set spec.domain to one domain slug, such as undercurrent.",
  );
});

test("refuses a spec.domain that is null, because null is not text", async () => {
  const record = JSON.stringify({
    metadata: { name: "leads" },
    spec: { environments: ["prod"], domain: null },
  });
  const reader = new ServiceRecordRequestReader(
    [undercurrent],
    serviceFiles(record, false),
  );
  await expect(reader.read("leads")).rejects.toThrow(
    "The service record at infra/services/leads.yaml has a spec.domain that is not text.",
  );
});
