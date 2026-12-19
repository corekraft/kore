import { beforeEach, expect, test, vi } from "vitest";
import { attachmentEnabled, attachmentFlag } from "./flag.js";
import { attach, type ProductAdapter } from "./attach.js";
import { runAttachStep } from "./deploy-step.js";
import type { AttachmentRequest } from "./request-reader.js";
import { memoryStore } from "./store.js";

vi.mock("./attach.js");

const knownDomains = ["factory", "kore-api", "undercurrent"];

const flagOff = attachmentEnabled({ features: { [attachmentFlag]: false } });
const flagOn = attachmentEnabled({ features: { [attachmentFlag]: true } });

const unknownDomainRequest: AttachmentRequest = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
  domain: "nonsuch",
};

const knownDomainRequest: AttachmentRequest = {
  ...unknownDomainRequest,
  domain: "undercurrent",
};

const noDomainRequest: AttachmentRequest = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
};

const adapter: ProductAdapter = {
  attach: vi.fn(),
  withdraw: vi.fn(),
};

const store = memoryStore();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(attach).mockResolvedValue({ kind: "accepted" });
});

test("proceeds and calls no adapter for an unknown domain when the flag is off", async () => {
  const adapterFor = vi.fn(() => adapter);

  const decision = await runAttachStep(
    [unknownDomainRequest],
    adapterFor,
    store,
    flagOff,
    knownDomains,
  );

  expect(decision).toEqual({ kind: "proceed" });
  expect(adapterFor).not.toHaveBeenCalled();
  expect(attach).not.toHaveBeenCalled();
});

test("asks the adapter for a domain it does not check when knownDomains is not given", async () => {
  const adapterFor = vi.fn(() => adapter);

  await runAttachStep([unknownDomainRequest], adapterFor, store, flagOn);

  expect(adapterFor).toHaveBeenCalledWith("flags");
  expect(attach).toHaveBeenCalledWith(unknownDomainRequest, adapter, store);
});

test("stops with the reason and next step, and asks no adapter, for an unknown domain", async () => {
  const adapterFor = vi.fn(() => adapter);

  const decision = await runAttachStep(
    [unknownDomainRequest],
    adapterFor,
    store,
    flagOn,
    knownDomains,
  );

  expect(decision).toEqual({
    kind: "stop",
    reason:
      "Unknown domain nonsuch. The domains are: factory, kore-api, undercurrent.",
    nextStep:
      "Set spec.domain in infra/services/orders.yaml to one of these domains, then deploy again. The running version stays.",
  });
  expect(adapterFor).not.toHaveBeenCalled();
  expect(attach).not.toHaveBeenCalled();
});

test("asks the adapter for a known domain and for a request with no domain, in order", async () => {
  const adapterFor = vi.fn(() => adapter);

  const decision = await runAttachStep(
    [knownDomainRequest, noDomainRequest],
    adapterFor,
    store,
    flagOn,
    knownDomains,
  );

  expect(decision).toEqual({ kind: "proceed" });
  expect(attach).toHaveBeenNthCalledWith(1, knownDomainRequest, adapter, store);
  expect(attach).toHaveBeenNthCalledWith(2, noDomainRequest, adapter, store);
  expect(attach).toHaveBeenCalledTimes(2);
});

test("stops for an unknown domain in the first request and asks only the second", async () => {
  const adapterFor = vi.fn(() => adapter);

  const decision = await runAttachStep(
    [unknownDomainRequest, knownDomainRequest],
    adapterFor,
    store,
    flagOn,
    knownDomains,
  );

  expect(decision).toMatchObject({ kind: "stop" });
  expect(attach).toHaveBeenCalledTimes(1);
  expect(attach).toHaveBeenCalledWith(knownDomainRequest, adapter, store);
  expect(adapterFor).toHaveBeenCalledTimes(1);
  expect(adapterFor).toHaveBeenCalledWith("flags");
});
