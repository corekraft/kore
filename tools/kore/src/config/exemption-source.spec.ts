import { beforeEach, expect, test, vi } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import { FileExemptionSource } from "./exemption-source.js";

vi.mock("node:fs/promises", () => ({ readdir: vi.fn(), readFile: vi.fn() }));

const files = new Map<string, string>();
const folders = new Map<string, string[]>();

beforeEach(() => {
  files.clear();
  folders.clear();
  vi.mocked(readFile).mockImplementation(async (path) => {
    const text = files.get(path as string);
    if (text === undefined) {
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    }
    return text;
  });
  vi.mocked(readdir).mockImplementation((async (path: string) => {
    const names = folders.get(path);
    if (names === undefined) {
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    }
    return names;
  }) as never);
});

const classification = [
  "{",
  '  "0017": { "home": "platform", "why": "Root." },',
  '  "0025": { "home": "mesh-security", "why": "Mesh.", },',
  '  "0066": { "home": "policy", "why": "Policy.", },',
  "}",
  "",
].join("\n");

test("reads each constraint's kind, name and exempt namespaces, flow or block style", async () => {
  vi.mocked(readdir).mockResolvedValue(["a.yaml", "b.yaml", "c.txt"] as never);
  files.set(
    "/r/infra/policies/gatekeeper/constraints/a.yaml",
    "kind: KoreA\nmetadata: { name: kore-a }\nspec:\n  parameters:\n    exemptNamespaces: [x, y]\n",
  );
  files.set(
    "/r/infra/policies/gatekeeper/constraints/b.yaml",
    "kind: KoreB\nmetadata: {name: kore-b}\nspec:\n  parameters:\n    exemptNamespaces:\n      [\n        z,\n        w\n      ]\n",
  );
  expect(await new FileExemptionSource("/r").constraints()).toEqual([
    { kind: "KoreA", name: "kore-a", exemptNamespaces: ["x", "y"] },
    { kind: "KoreB", name: "kore-b", exemptNamespaces: ["z", "w"] },
  ]);
});

test("reads exempt namespaces, static pass namespaces and gate writers from block lists, and stops at the end of each list", async () => {
  vi.mocked(readdir).mockResolvedValue(["a.yaml"] as never);
  files.set(
    "/r/infra/policies/gatekeeper/constraints/a.yaml",
    "kind: KoreA\nmetadata: { name: kore-a }\nspec:\n  parameters:\n    exemptNamespaces:\n      - x\n\n      - y\n    other:\n      - z\n",
  );
  files.set(
    "/r/infra/charts/image-policy/values.yaml",
    "staticPassNamespaces:\n  - a\n  - b\nother: [c]\n",
  );
  files.set(
    "/r/infra/charts/admission-gate/templates/rbac.yaml",
    "rules:\n  - resources: [koreapplicationadmission]\n    resourceNames:\n      - g\n      - h\n  - resources: [namespaces]\n",
  );
  const source = new FileExemptionSource("/r");
  expect(await source.constraints()).toEqual([
    { kind: "KoreA", name: "kore-a", exemptNamespaces: ["x", "y"] },
  ]);
  expect(await source.staticPassNamespaces()).toEqual(["a", "b"]);
  expect(await source.gateWriters()).toEqual(["g", "h"]);
});

test("a constraint without exemptNamespaces exempts nothing", async () => {
  vi.mocked(readdir).mockResolvedValue(["a.yaml"] as never);
  files.set(
    "/r/infra/policies/gatekeeper/constraints/a.yaml",
    "kind: KoreA\nmetadata: { name: kore-a }\nspec: {}\n",
  );
  expect(await new FileExemptionSource("/r").constraints()).toEqual([
    { kind: "KoreA", name: "kore-a", exemptNamespaces: [] },
  ]);
});

test("reads the listed exemptions from the catalog file", async () => {
  const entry = {
    kind: "K",
    name: "n",
    namespace: "x",
    component: "c",
    adr: 1,
    reason: "r",
  };
  files.set(
    "/r/infra/catalog/gatekeeper-exemptions.yaml",
    JSON.stringify({ exemptions: [entry] }),
  );
  expect(await new FileExemptionSource("/r").listed()).toEqual([entry]);
});

test("reads an ADR in its classified home: a platform ADR in docs/decisions, a domain's in docs/domains/<slug>/decisions", async () => {
  files.set("/r/docs/decisions/classification.yaml", classification);
  folders.set("/r/docs/decisions", ["0017-root.md", "classification.yaml"]);
  folders.set("/r/docs/domains", ["mesh-security"]);
  folders.set("/r/docs/domains/mesh-security/decisions", ["0025-x.md"]);
  files.set("/r/docs/decisions/0017-root.md", "---\nstatus: accepted\n---\n");
  files.set(
    "/r/docs/domains/mesh-security/decisions/0025-x.md",
    "---\nstatus: superseded\n---\n",
  );
  const source = new FileExemptionSource("/r");
  expect(await source.adrStatus(17)).toBe("accepted");
  expect(await source.adrStatus(25)).toBe("superseded");
});

test("an ADR classified to a domain whose folder has no file is undefined, as a missing ADR", async () => {
  files.set("/r/docs/decisions/classification.yaml", classification);
  folders.set("/r/docs/decisions", ["classification.yaml"]);
  expect(await new FileExemptionSource("/r").adrStatus(66)).toBeUndefined();
  expect(await new FileExemptionSource("/r").adrStatus(5)).toBeUndefined();
});

test("moved.md is not read: an ADR it lists is undefined when its file is not in its classified home", async () => {
  files.set("/r/docs/decisions/classification.yaml", classification);
  folders.set("/r/docs/decisions", ["moved.md", "classification.yaml"]);
  files.set(
    "/r/docs/decisions/moved.md",
    "- ADR 0025 (mesh-security): [`docs/domains/mesh-security/decisions/0025-x.md`](../domains/mesh-security/decisions/0025-x.md)\n",
  );
  const source = new FileExemptionSource("/r");
  expect(await source.adrStatus(25)).toBeUndefined();
  expect(vi.mocked(readFile)).not.toHaveBeenCalledWith(
    "/r/docs/decisions/moved.md",
    "utf8",
  );
});

test("an ADR file outside its classified home is refused, naming the file, its home folder and the fix", async () => {
  files.set("/r/docs/decisions/classification.yaml", classification);
  folders.set("/r/docs/decisions", ["0025-x.md", "classification.yaml"]);
  await expect(new FileExemptionSource("/r").adrStatus(25)).rejects.toThrow(
    "exemption check: ADR 0025 is in docs/decisions/0025-x.md, but docs/decisions/classification.yaml gives it home mesh-security, whose folder is docs/domains/mesh-security/decisions; run harness adr move mesh-security, which moves it there, then retry",
  );
});

test("an ADR file in another domain's folder is refused, naming the fix as a git mv into its home", async () => {
  files.set("/r/docs/decisions/classification.yaml", classification);
  folders.set("/r/docs/decisions", ["classification.yaml"]);
  folders.set("/r/docs/domains", ["policy", "mesh-security"]);
  folders.set("/r/docs/domains/mesh-security/decisions", ["0066-x.md"]);
  await expect(new FileExemptionSource("/r").adrStatus(66)).rejects.toThrow(
    "exemption check: ADR 0066 is in docs/domains/mesh-security/decisions/0066-x.md, but docs/decisions/classification.yaml gives it home policy, whose folder is docs/domains/policy/decisions; move it into that folder with git mv, then retry",
  );
});

test("an ADR file with no classification entry is refused, naming the file and the fix", async () => {
  files.set("/r/docs/decisions/classification.yaml", classification);
  folders.set("/r/docs/decisions", ["0099-new.md", "classification.yaml"]);
  await expect(new FileExemptionSource("/r").adrStatus(99)).rejects.toThrow(
    "exemption check: ADR 0099 is in docs/decisions/0099-new.md, but docs/decisions/classification.yaml has no entry for it; add its number with its home domain or platform (write-adr skill), then retry",
  );
});

test("application namespaces are the directories under apps/", async () => {
  vi.mocked(readdir).mockResolvedValue([
    { name: "reference", isDirectory: () => true },
    { name: "README.md", isDirectory: () => false },
  ] as never);
  expect(await new FileExemptionSource("/r").applicationNamespaces()).toEqual([
    "reference",
  ]);
});

test("static-pass namespaces are read from the image-policy chart values", async () => {
  files.set(
    "/r/infra/charts/image-policy/values.yaml",
    "trust: {}\nstaticPassNamespaces: [cnpg-system, istio-system]\nupstreamImages:\n  - x\n",
  );
  expect(await new FileExemptionSource("/r").staticPassNamespaces()).toEqual([
    "cnpg-system",
    "istio-system",
  ]);
});

test("no staticPassNamespaces key means no static-pass namespace", async () => {
  files.set("/r/infra/charts/image-policy/values.yaml", "trust: {}\n");
  expect(await new FileExemptionSource("/r").staticPassNamespaces()).toEqual(
    [],
  );
});

test("gate writers are the gate names the admission-gate role may update", async () => {
  files.set(
    "/r/infra/charts/admission-gate/templates/rbac.yaml",
    "rules:\n  - resources: [koreapplicationadmission]\n    verbs: [create]\n  - apiGroups: [constraints.gatekeeper.sh]\n    resources: [koreapplicationadmission]\n    resourceNames: [kore-application-admission]\n    verbs: [get]\n",
  );
  expect(await new FileExemptionSource("/r").gateWriters()).toEqual([
    "kore-application-admission",
  ]);
});

const enoent = () =>
  Object.assign(new Error("ENOENT: no such file"), { code: "ENOENT" });

test.each([
  [
    "constraints",
    "infra/policies/gatekeeper/constraints",
    (s: FileExemptionSource) => s.constraints(),
  ],
  [
    "adrStatus",
    "docs/decisions/classification.yaml",
    (s: FileExemptionSource) => s.adrStatus(66),
  ],
  [
    "applicationNamespaces",
    "apps",
    (s: FileExemptionSource) => s.applicationNamespaces(),
  ],
])(
  "a missing directory under %s names the path and the fix",
  async (_name, path, run) => {
    vi.mocked(readdir).mockRejectedValue(enoent());
    await expect(run(new FileExemptionSource("/r"))).rejects.toThrow(
      `exemption check: /r/${path} does not exist; run kore from a full repository checkout`,
    );
  },
);

test.each([
  [
    "infra/charts/image-policy/values.yaml",
    (s: FileExemptionSource) => s.staticPassNamespaces(),
  ],
  [
    "infra/charts/admission-gate/templates/rbac.yaml",
    (s: FileExemptionSource) => s.gateWriters(),
  ],
])("a missing %s names the path and the fix", async (path, run) => {
  await expect(run(new FileExemptionSource("/r"))).rejects.toThrow(
    `exemption check: /r/${path} does not exist; run kore from a full repository checkout`,
  );
});

test("a missing exemptions catalog file names the path and the fix", async () => {
  await expect(new FileExemptionSource("/r").listed()).rejects.toThrow(
    "exemption check: /r/infra/catalog/gatekeeper-exemptions.yaml does not exist; run kore from a full repository checkout",
  );
});

test("an error that is not a missing path is rethrown unchanged", async () => {
  const denied = Object.assign(new Error("EACCES"), { code: "EACCES" });
  vi.mocked(readdir).mockRejectedValue(denied);
  await expect(new FileExemptionSource("/r").constraints()).rejects.toBe(
    denied,
  );
});
