import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  checkFlagStateChange,
  type FlagStateChange,
  type FlagStatePorts,
  type ReleaseFile,
  type VerifiedFlagsManifest,
} from "./flag-state-change.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

const environment = { features: { "app-delivery-queue": true } };
const off = JSON.stringify({ flags: { "checkout.new-cart": false } });
const on = JSON.stringify({ flags: { "checkout.new-cart": true } });
const release: ReleaseFile = {
  spec: {
    components: {
      web: { digest: "sha256:web" },
      api: { digest: "sha256:api" },
    },
  },
};

function manifest(
  overrides: Partial<VerifiedFlagsManifest> = {},
): VerifiedFlagsManifest {
  return {
    service: "checkout",
    flags: [{ name: "checkout.new-cart" }],
    ...overrides,
  };
}

function fakePorts(overrides: Partial<FlagStatePorts> = {}): FlagStatePorts {
  return {
    releaseFile: { read: vi.fn(async () => release) },
    verifiedManifest: { read: vi.fn(async () => manifest()) },
    parseFlagState: vi.fn(() => ({ state: {}, failures: [] })),
    ...overrides,
  };
}

function decide(
  ports: FlagStatePorts,
  overrides: Partial<FlagStateChange> = {},
) {
  return checkFlagStateChange(
    environment,
    { service: "checkout", oldState: off, newState: on, ...overrides },
    ports,
  );
}

function refusedWith(text: string) {
  return { action: "refused", reason: expect.stringContaining(text) };
}

function allowedWith(text: string) {
  return { action: "allowed", reason: expect.stringContaining(text) };
}

function expectNoPortRead(ports: FlagStatePorts) {
  expect(ports.releaseFile.read).not.toHaveBeenCalled();
  expect(ports.verifiedManifest.read).not.toHaveBeenCalled();
  expect(ports.parseFlagState).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset().mockReturnValue(true);
});

test("reads app-delivery-queue first, and refuses every change while it is off without reading a port", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const ports = fakePorts();
  await expect(decide(ports)).resolves.toEqual(
    refusedWith("app-delivery-queue"),
  );
  await expect(decide(ports, { oldState: on, newState: off })).resolves.toEqual(
    refusedWith("app-delivery-queue"),
  );
  expectNoPortRead(ports);
  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    "app-delivery-queue",
  );
});

test("allows a turn-on when the release file, every verified manifest and the parse all pass", async () => {
  const ports = fakePorts();
  await expect(decide(ports)).resolves.toEqual(
    allowedWith("checkout.new-cart turns on for checkout"),
  );
  expect(ports.releaseFile.read).toHaveBeenCalledWith("checkout");
  expect(ports.verifiedManifest.read).toHaveBeenCalledWith("sha256:web");
  expect(ports.verifiedManifest.read).toHaveBeenCalledWith("sha256:api");
  expect(ports.parseFlagState).toHaveBeenCalledWith(on, manifest());
});

test.each([
  [
    "the release file is absent",
    { releaseFile: { read: async () => undefined } },
    "is absent or names no component, so checkout.new-cart",
  ],
  [
    "the release file names no component",
    { releaseFile: { read: async () => ({ spec: { components: {} } }) } },
    "is absent or names no component, so checkout.new-cart",
  ],
  [
    "the release file cannot be read",
    {
      releaseFile: {
        read: async () => {
          throw new Error("the store is unreachable");
        },
      },
    },
    "the release file of checkout could not be read (the store is unreachable)",
  ],
  [
    "a component attestation does not verify",
    {
      verifiedManifest: {
        read: async (digest: string) => {
          if (digest === "sha256:api") {
            throw new Error("the signature of sha256:api does not verify");
          }
          return manifest();
        },
      },
    },
    "the flags manifest attestation of component api (digest sha256:api) does not verify or cannot be read",
  ],
  [
    "a manifest names a different service",
    { verifiedManifest: { read: async () => manifest({ service: "search" }) } },
    "names the service search, not checkout, so",
  ],
  [
    "the components declare different lists",
    {
      verifiedManifest: {
        read: async (digest: string) =>
          digest === "sha256:api"
            ? manifest({
                flags: [
                  { name: "checkout.new-cart" },
                  { name: "checkout.old-cart" },
                ],
              })
            : manifest(),
      },
    },
    "component api declares checkout.new-cart, checkout.old-cart, but component web declares checkout.new-cart",
  ],
  [
    "parseFlagState returns a failure",
    {
      parseFlagState: vi.fn(() => ({
        failures: [
          "flag checkout.new-cart is not declared in flags.yaml; declare it in the app's manifest before its state is set",
        ],
      })),
    },
    "does not parse against its verified manifest: flag checkout.new-cart is not declared",
  ],
  [
    "parseFlagState returns neither a state nor a failure",
    { parseFlagState: vi.fn(() => ({ failures: [] })) },
    "the parser returned no state",
  ],
])("refuses a turn-on when %s", async (_, overrides, reason) => {
  await expect(decide(fakePorts(overrides))).resolves.toEqual(
    refusedWith(reason),
  );
});

test.each([
  [
    "a turn-on whose new state names a flag without the service prefix",
    { newState: JSON.stringify({ flags: { "search.rank": true } }) },
    'name must start with the service prefix "checkout."',
  ],
  [
    "a turn-off whose new state names a flag without the service prefix",
    {
      oldState: on,
      newState: JSON.stringify({ flags: { "search.rank": false } }),
    },
    'name must start with the service prefix "checkout."',
  ],
  [
    "a turn-off whose new state holds a value that is not boolean",
    {
      oldState: on,
      newState: JSON.stringify({ flags: { "checkout.new-cart": "off" } }),
    },
    "the state must be true or false",
  ],
  [
    "a state that is not JSON",
    { oldState: on, newState: "flags:\n  checkout.new-cart: false" },
    "write it in JSON syntax",
  ],
])("refuses %s before any port is read", async (_, overrides, reason) => {
  const ports = fakePorts();
  await expect(decide(ports, overrides)).resolves.toEqual(refusedWith(reason));
  expectNoPortRead(ports);
});

test.each([
  ["a turn-off", { oldState: on, newState: off }],
  [
    "the removal of a retired name",
    {
      oldState: JSON.stringify({
        flags: { "checkout.retired": true, "checkout.new-cart": false },
      }),
      newState: off,
    },
  ],
  ["a change that turns no flag on", { oldState: off, newState: off }],
])("allows %s without reading any port", async (_, overrides) => {
  const ports = fakePorts();
  await expect(decide(ports, overrides)).resolves.toEqual(
    allowedWith("no flag of checkout turns on"),
  );
  expectNoPortRead(ports);
});

test.each([
  ["a flag missing from the old state", JSON.stringify({ flags: {} })],
  ["an unreadable old state", "not a state"],
])(
  "treats %s as all flags off, so the turn-on runs the manifest checks",
  async (_, oldState) => {
    const ports = fakePorts();
    await expect(decide(ports, { oldState })).resolves.toEqual(
      allowedWith("checkout.new-cart turns on"),
    );
    expect(ports.releaseFile.read).toHaveBeenCalled();
  },
);
