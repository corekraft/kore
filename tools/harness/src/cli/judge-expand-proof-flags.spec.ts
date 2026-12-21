import { describe, expect, it, vi } from "vitest";
import { flagRefusals, refusalsOf } from "./judge-expand-proof-flags.js";

const REPO = "corekraft/kore";
const CATALOG = "infra/catalog/flags.yaml";
const IDEA = "docs/ideas/0007-new.md";
const PATCH = '+      "name": "new-flag",\n';
const LOCAL = ["local", "k3d-kore-local"];

function catalogRow(patch: string | null): string {
  return `${JSON.stringify([CATALOG, patch])}\n`;
}

function catalogOf(flags: Record<string, string[]>): string {
  return JSON.stringify({
    flags: Object.entries(flags).map(([name, applies]) => ({
      name,
      kind: "feature",
      applies,
    })),
  });
}

function outcomeIdea(fields: Record<string, string>): string {
  return [
    "---",
    "summary: New flag",
    "hypothesis: The flag runs where it applies",
    "expected-outcome: The flag is proven there",
    "measurement: The outcome record",
    "safety-pattern: none",
    "date: 2026-12-21",
    "---",
    "",
    "# Idea 0007: New flag",
    "",
    "## Outcome",
    ...Object.entries(fields).map(([key, value]) => `- ${key}: ${value}`),
    "",
  ].join("\n");
}

const CONFIRMED = {
  Kind: "verification",
  Result: "confirmed",
  Flag: "new-flag",
  Source: "live-run",
};

function github({
  files = catalogRow(PATCH),
  catalog = catalogOf({ "new-flag": ["local"] }),
  idea,
}: { files?: string; catalog?: string; idea?: string } = {}) {
  return vi.fn(async (args: readonly string[]) => {
    const path = args.find((arg) => arg.startsWith("repos/")) ?? "";
    if (path.includes("/pulls/")) {
      return files;
    }
    if (path.includes(CATALOG)) {
      return catalog;
    }
    if (path === `repos/${REPO}/contents/docs/ideas?ref=main`) {
      return idea === undefined ? "" : "0007-new.md\n";
    }
    if (path === `repos/${REPO}/contents/${IDEA}?ref=main`) {
      return idea ?? "";
    }
    return "";
  });
}

describe("flagRefusals passes an expand PR that adds no flag", () => {
  it("passes, and reads no catalog, when the expand PR does not change the flag catalog", async () => {
    const api = github({ files: "" });
    expect(await flagRefusals(api, REPO, 42, LOCAL)).toEqual({
      kind: "passed",
    });
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("passes a catalog patch that only removes a flag, because it adds no flag to check", async () => {
    const api = github({ files: catalogRow('-  "name": "old",\n') });
    expect(await flagRefusals(api, REPO, 42, LOCAL)).toEqual({
      kind: "passed",
    });
    expect(api).toHaveBeenCalledTimes(1);
  });
});

describe("flagRefusals passes a flag once its proving environment confirms it on main", () => {
  it("passes a flag that applies to local when main confirms it locally", async () => {
    const api = github({
      idea: outcomeIdea({ ...CONFIRMED, Environment: "local" }),
    });
    expect(await flagRefusals(api, REPO, 42, LOCAL)).toEqual({
      kind: "passed",
    });
  });

  it("passes a local flag confirmed under the kube context alias of local", async () => {
    const api = github({
      idea: outcomeIdea({ ...CONFIRMED, Environment: "k3d-kore-local" }),
    });
    expect(await flagRefusals(api, REPO, 42, LOCAL)).toEqual({
      kind: "passed",
    });
  });

  it("passes a flag that applies only to vps when main confirms it by a vps live run", async () => {
    const api = github({
      catalog: catalogOf({ "new-flag": ["vps"] }),
      idea: outcomeIdea({ ...CONFIRMED, Environment: "vps" }),
    });
    expect(await flagRefusals(api, REPO, 42, LOCAL)).toEqual({
      kind: "passed",
    });
  });
});

describe("flagRefusals refuses a flag that its proving environment has not confirmed", () => {
  it("refuses a vps-only flag that only a local outcome confirms, and the refusal names --environment vps", async () => {
    const api = github({
      catalog: catalogOf({ "new-flag": ["vps"] }),
      idea: outcomeIdea({ ...CONFIRMED, Environment: "local" }),
    });
    const check = await flagRefusals(api, REPO, 42, LOCAL);
    expect(check).toEqual({
      kind: "unverified",
      flags: [{ name: "new-flag", environment: "vps" }],
    });
    expect(refusalsOf(42, check).join("\n")).toContain("--environment vps");
  });

  it("refuses a vps-only flag whose vps outcome is an owner waiver, not a live run", async () => {
    const api = github({
      catalog: catalogOf({ "new-flag": ["vps"] }),
      idea: outcomeIdea({
        ...CONFIRMED,
        Environment: "vps",
        Source: "owner-waiver",
      }),
    });
    expect(await flagRefusals(api, REPO, 42, LOCAL)).toEqual({
      kind: "unverified",
      flags: [{ name: "new-flag", environment: "vps" }],
    });
  });

  it("refuses a local flag whose only outcome is a vps outcome", async () => {
    const api = github({
      idea: outcomeIdea({ ...CONFIRMED, Environment: "vps" }),
    });
    expect(await flagRefusals(api, REPO, 42, LOCAL)).toEqual({
      kind: "unverified",
      flags: [{ name: "new-flag", environment: "local" }],
    });
  });

  it("names only the added flag without a confirmed outcome in its proving environment", async () => {
    const api = github({
      files: catalogRow(
        '+      "name": "local-flag",\n+      "name": "vps-flag",\n',
      ),
      catalog: catalogOf({ "local-flag": ["local"], "vps-flag": ["vps"] }),
      idea: outcomeIdea({
        ...CONFIRMED,
        Flag: "local-flag",
        Environment: "local",
      }),
    });
    expect(await flagRefusals(api, REPO, 42, LOCAL)).toEqual({
      kind: "unverified",
      flags: [{ name: "vps-flag", environment: "vps" }],
    });
  });
});

describe("flagRefusals reads GitHub's answer for the changed files", () => {
  it("asks GitHub for the changed files with a jq filter that reads each file in the array", async () => {
    const api = github({ files: "" });
    await flagRefusals(api, REPO, 42, LOCAL);
    expect(api).toHaveBeenCalledWith([
      "api",
      "--paginate",
      "repos/corekraft/kore/pulls/42/files",
      "--jq",
      `.[] | select(.filename == "${CATALOG}") | [.filename, .patch] | @json`,
    ]);
  });

  it("reports unreadable files when a changed-file row is not JSON", async () => {
    expect(
      await flagRefusals(github({ files: "not json\n" }), REPO, 42, LOCAL),
    ).toEqual({ kind: "unreadable-files" });
  });

  it("refuses with the unreadable-patch refusal when GitHub gives no patch for the catalog", async () => {
    const check = await flagRefusals(
      github({ files: catalogRow(null) }),
      REPO,
      42,
      LOCAL,
    );
    expect(check.kind).toBe("unreadable-patch");
  });
});

describe("refusalsOf words each refusal for the person who ran the command", () => {
  it("gives no refusal for a passed check", () => {
    expect(refusalsOf(42, { kind: "passed" })).toEqual([]);
  });

  it("names harness judge expand-proof with the PR in the unreadable-output refusal", () => {
    expect(refusalsOf(42, { kind: "unreadable-files" })).toEqual([
      "gh returned unreadable output for the changed files of expand PR #42. Check `gh auth status`, then rerun `harness judge expand-proof 42`.",
    ]);
  });

  it("gives each catalog refusal the flag check already carries", () => {
    const refusals = ["catalog refusal one", "catalog refusal two"];
    expect(refusalsOf(42, { kind: "unreadable-catalog", refusals })).toEqual(
      refusals,
    );
  });

  it("gives one local refusal per flag, each naming the flag, local and harness judge expand-proof", () => {
    const check = {
      kind: "unverified" as const,
      flags: [
        { name: "a-flag", environment: "local" },
        { name: "b-flag", environment: "local" },
      ],
    };
    expect(refusalsOf(42, check)).toEqual([
      "flag a-flag, added to infra/catalog/flags.yaml by expand PR #42, has no confirmed local verification outcome on main. Record one with `harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag a-flag --environment local --evidence <run> --summary <text> --path <flagged path>`, merge it to main, then rerun `harness judge expand-proof 42`.",
      "flag b-flag, added to infra/catalog/flags.yaml by expand PR #42, has no confirmed local verification outcome on main. Record one with `harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag b-flag --environment local --evidence <run> --summary <text> --path <flagged path>`, merge it to main, then rerun `harness judge expand-proof 42`.",
    ]);
  });

  it("gives a non-local refusal that names the environment and the release lock it ran on", () => {
    const [refusal] = refusalsOf(42, {
      kind: "unverified",
      flags: [{ name: "vps-flag", environment: "vps" }],
    });
    expect(refusal).toContain("has no confirmed vps verification outcome");
    expect(refusal).toContain("--source live-run");
    expect(refusal).toContain("--environment vps");
    expect(refusal).toContain("--lock release --charts <the lock's charts>");
  });
});
