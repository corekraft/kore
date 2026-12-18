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
    parseFlagState: vi.fn(() => ({
      state: { flags: { "checkout.new-cart": true } },
      failures: [],
    })),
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

test("refuses every flag state change while app-delivery-queue is off, reads no port, and the reason names the flag", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const ports = fakePorts();
  await expect(decide(ports)).resolves.toEqual(
    refusedWith("app-delivery-queue"),
  );
  await expect(decide(ports, { oldState: on, newState: off })).resolves.toEqual(
    refusedWith("app-delivery-queue"),
  );
  expectNoPortRead(ports);
});

test("reads app-delivery-queue through featureEnabled before it checks the state", async () => {
  await decide(fakePorts());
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
  ["absent", undefined],
  ["without a component", { spec: { components: {} } }],
])(
  "refuses a turn-on when the release file is %s, and says how to publish the service",
  async (_, file) => {
    const ports = fakePorts({ releaseFile: { read: async () => file } });
    await expect(decide(ports)).resolves.toEqual(
      refusedWith("is absent or names no component, so checkout.new-cart"),
    );
    expect(ports.verifiedManifest.read).not.toHaveBeenCalled();
  },
);

test("refuses a turn-on and names the release file when the release file cannot be read", async () => {
  const ports = fakePorts({
    releaseFile: {
      read: async () => {
        throw new Error("the store is unreachable");
      },
    },
  });
  await expect(decide(ports)).resolves.toEqual(
    refusedWith(
      "the release file of checkout could not be read (the store is unreachable)",
    ),
  );
});

test("refuses a turn-on and names the component whose attestation does not verify or cannot be read", async () => {
  const ports = fakePorts({
    verifiedManifest: {
      read: async (digest: string) => {
        if (digest === "sha256:api") {
          throw new Error("the signature of sha256:api does not verify");
        }
        return manifest();
      },
    },
  });
  await expect(decide(ports)).resolves.toEqual(
    refusedWith(
      "the flags manifest attestation of component api (digest sha256:api) does not verify or cannot be read",
    ),
  );
  expect(ports.parseFlagState).not.toHaveBeenCalled();
});

test("refuses a turn-on when the manifest names a different service", async () => {
  const ports = fakePorts({
    verifiedManifest: { read: async () => manifest({ service: "search" }) },
  });
  await expect(decide(ports)).resolves.toEqual(
    refusedWith("names the service search, not checkout, so"),
  );
});

test("refuses a turn-on when the components declare different lists, and names both components", async () => {
  const ports = fakePorts({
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
  });
  await expect(decide(ports)).resolves.toEqual(
    refusedWith(
      "component api declares checkout.new-cart, checkout.old-cart, but component web declares checkout.new-cart",
    ),
  );
});

test("refuses a turn-on and names the failure when parseFlagState returns a failure", async () => {
  const ports = fakePorts({
    parseFlagState: vi.fn(() => ({
      failures: [
        "flag checkout.new-cart is not declared in flags.yaml; declare it in the app's manifest before its state is set",
      ],
    })),
  });
  await expect(decide(ports)).resolves.toEqual(
    refusedWith(
      "does not parse against its verified manifest: flag checkout.new-cart is not declared",
    ),
  );
});

test("refuses a turn-on when parseFlagState returns neither a state nor a failure", async () => {
  const ports = fakePorts({ parseFlagState: vi.fn(() => ({ failures: [] })) });
  await expect(decide(ports)).resolves.toEqual(
    refusedWith("the parser returned no state"),
  );
});

test("refuses a turn-on whose new state holds a flag name without the service prefix, before any port is read", async () => {
  const ports = fakePorts();
  await expect(
    decide(ports, {
      newState: JSON.stringify({ flags: { "search.rank": true } }),
    }),
  ).resolves.toEqual(
    refusedWith('name must start with the service prefix "checkout."'),
  );
  expectNoPortRead(ports);
});

test("allows a turn-off without reading any port", async () => {
  const ports = fakePorts();
  await expect(decide(ports, { oldState: on, newState: off })).resolves.toEqual(
    allowedWith("no flag of checkout turns on"),
  );
  expectNoPortRead(ports);
});

test("allows the removal of a retired name without reading any port", async () => {
  const ports = fakePorts();
  await expect(
    decide(ports, {
      oldState: JSON.stringify({
        flags: { "checkout.retired": true, "checkout.new-cart": false },
      }),
      newState: off,
    }),
  ).resolves.toMatchObject({ action: "allowed" });
  expectNoPortRead(ports);
});

test("allows a change that turns no flag on without reading any port", async () => {
  const ports = fakePorts();
  await expect(
    decide(ports, { oldState: off, newState: off }),
  ).resolves.toEqual(allowedWith("no flag of checkout turns on"));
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

test("refuses a turn-off whose new state holds a value that is not boolean", async () => {
  await expect(
    decide(fakePorts(), {
      oldState: on,
      newState: JSON.stringify({ flags: { "checkout.new-cart": "off" } }),
    }),
  ).resolves.toEqual(refusedWith("the state must be true or false"));
});

test("refuses a turn-off whose new state names a flag without the service prefix", async () => {
  await expect(
    decide(fakePorts(), {
      oldState: on,
      newState: JSON.stringify({ flags: { "search.rank": false } }),
    }),
  ).resolves.toEqual(
    refusedWith('name must start with the service prefix "checkout."'),
  );
});

test("refuses a state that is not JSON, and says to write it in JSON syntax", async () => {
  await expect(
    decide(fakePorts(), {
      oldState: on,
      newState: "flags:\n  checkout.new-cart: false",
    }),
  ).resolves.toEqual(refusedWith("write it in JSON syntax"));
});
