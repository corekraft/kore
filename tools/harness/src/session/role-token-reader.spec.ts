import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { readerAppToken } from "./role-token.js";

interface Signer {
  update(data: string): Signer;
  sign(key: string): Buffer;
}

const crypto = vi.hoisted(() => ({
  createSign: vi.fn<(algorithm: string) => Signer>(),
}));

vi.mock("node:crypto", () => crypto);
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const PEM = "-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----\n";
const WIZARD = "tools/harness/wizards/identities.sh";
const READER_MINT =
  "https://api.github.com/app/installations/8080/access_tokens";
const KEYCHAIN: Record<string, string | undefined> = {
  "kore.reader.app-id": "4242",
  "kore.reader.installation-id": "8080",
  "kore.reader.private-key": Buffer.from(PEM).toString("base64"),
};
const READ_ONLY_GRANT = {
  repositories: ["kore", "undercurrent"],
  permissions: {
    contents: "read",
    pull_requests: "read",
    issues: "read",
    checks: "read",
    actions: "read",
    statuses: "read",
    metadata: "read",
  },
};

let deps: FakeDeps;

function signer(signature: Buffer) {
  const update = vi.fn((_data: string): Signer => self);
  const sign = vi.fn((_key: string) => signature);
  const self: Signer = { update, sign };
  return { signer: self, update, sign };
}

function answer(
  items: Record<string, string | undefined>,
  curl: { code: number; stdout: string; stderr: string } = {
    code: 0,
    stdout: '{"token":"ghs_t"}',
    stderr: "",
  },
): void {
  deps.runner.run.mockImplementation((command, args) => {
    if (command === "curl") {
      return Promise.resolve(curl);
    }
    const value = items[String(args[args.indexOf("-s") + 1])];
    return Promise.resolve(
      value === undefined
        ? { stdout: "", stderr: "", code: 44 }
        : { stdout: `${value}\n`, stderr: "", code: 0 },
    );
  });
}

function grantSent(): unknown {
  const args = deps.runner.run.mock.calls.at(-1)?.[1] ?? [];
  return JSON.parse(String(args[args.indexOf("--data") + 1]));
}

beforeEach(() => {
  deps = fakeDeps();
  crypto.createSign.mockReturnValue(signer(Buffer.from("signed")).signer);
  answer(KEYCHAIN);
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features: { "role-tokens": true },
  });
});

describe("readerAppToken mints the kore-reader App's read-only token", () => {
  it("mints a token whose grant reads kore and undercurrent and writes nothing", async () => {
    await expect(readerAppToken(deps)).resolves.toEqual({ token: "ghs_t" });

    const [command, args] = deps.runner.run.mock.calls.at(-1) ?? [];
    expect(command).toBe("curl");
    expect(args).toContain(READER_MINT);
    expect(grantSent()).toEqual(READ_ONLY_GRANT);
  });

  it("signs the reader's JWT with the reader App id, never another App's", async () => {
    const jwt = signer(Buffer.from("signed"));
    crypto.createSign.mockReturnValue(jwt.signer);

    await readerAppToken(deps);

    expect(jwt.sign).toHaveBeenCalledExactlyOnceWith(PEM);
    const [unsigned] = jwt.update.mock.calls[0] ?? [""];
    const payload = JSON.parse(
      Buffer.from(String(unsigned).split(".")[1] ?? "", "base64url").toString(),
    ) as Record<string, unknown>;
    expect(payload["iss"]).toBe("4242");
  });

  it("reads the reader's three keychain items under the kore account", async () => {
    await readerAppToken(deps);

    const services = deps.runner.run.mock.calls
      .filter(([command]) => command === "security")
      .map(([, args]) => args[args.indexOf("-s") + 1]);
    expect(services).toEqual([
      "kore.reader.app-id",
      "kore.reader.installation-id",
      "kore.reader.private-key",
    ]);
  });

  it("names the reader identity and the wizard when its app-id is missing", async () => {
    answer({ ...KEYCHAIN, "kore.reader.app-id": undefined });

    await expect(readerAppToken(deps)).resolves.toEqual({
      error: `The reader identity is missing: keychain item kore.reader.app-id was not found. Create it with \`bash ${WIZARD}\`, then rerun.`,
    });
  });

  it("names GitHub's message, and never the body, when the reader's mint is refused", async () => {
    answer(KEYCHAIN, {
      code: 22,
      stderr: "curl: (22) The requested URL returned error: 403",
      stdout: '{"message":"Resource not accessible","token":"ghs_leak"}',
    });

    const result = await readerAppToken(deps);

    expect(result).toEqual({
      error: `Could not mint a kore-reader installation token (curl: (22) The requested URL returned error: 403: Resource not accessible). Check the App is installed on corekraft/kore and corekraft/undercurrent (set its repositories at https://github.com/organizations/corekraft/settings/apps/kore-reader/installations) and its key is current: \`bash ${WIZARD}\`.`,
    });
    expect(JSON.stringify(result)).not.toContain("ghs_leak");
  });
});
