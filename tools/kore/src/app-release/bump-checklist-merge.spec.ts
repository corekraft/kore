import { expect, test, vi } from "vitest";
import {
  mergeBumpWhenItemsPass,
  type ChecklistChecks,
  type MergeCommandPort,
} from "./bump-checklist-merge.js";
import { failed, passed, type ChecklistItem } from "./bump-checklist-result.js";

const items: ChecklistItem[] = [
  "diff-scope",
  "signer-trusted",
  "signature-and-attestations",
  "attested-repository",
  "version-greater",
  "digest-not-rejected",
  "registry-holds-digest",
  "flags-default-off",
  "safety-pattern",
];

const bothOn = {
  features: { "app-delivery": true, "app-delivery-bump-checklist": true },
};

function checksWith(
  overrides: Partial<
    Record<ChecklistItem, () => ReturnType<typeof passed>>
  > = {},
): ChecklistChecks {
  const checks = {} as ChecklistChecks;
  for (const item of items) {
    checks[item] = vi.fn(overrides[item] ?? (() => passed(item)));
  }
  return checks;
}

function commandOf() {
  let merged = false;
  return {
    isMerged: vi.fn(async () => merged),
    merge: vi.fn(async () => {
      merged = true;
    }),
  } satisfies MergeCommandPort & Record<string, unknown>;
}

test("merges the bump once when every checklist item passes", async () => {
  const command = commandOf();
  const checks = checksWith();
  expect(await mergeBumpWhenItemsPass(bothOn, 42, checks, command)).toEqual({
    verdict: "merged",
    pullRequest: 42,
  });
  expect(command.merge).toHaveBeenCalledTimes(1);
  expect(command.merge).toHaveBeenCalledWith(42);
  for (const item of items) {
    expect(checks[item]).toHaveBeenCalledTimes(1);
  }
});

test("holds the bump open with no merge command and names the failed item when one checklist item fails", async () => {
  const command = commandOf();
  const reason =
    "the signer x is not trusted: it is not one of the exact subjects on the trust list";
  const checks = checksWith({
    "signer-trusted": () => failed("signer-trusted", reason),
  });
  expect(await mergeBumpWhenItemsPass(bothOn, 42, checks, command)).toEqual({
    verdict: "held",
    pullRequest: 42,
    failed: [failed("signer-trusted", reason)],
  });
  expect(command.merge).not.toHaveBeenCalled();
});

test("names every failed checklist item, not only the first one", async () => {
  const command = commandOf();
  const checks = checksWith({
    "diff-scope": () =>
      failed("diff-scope", "the pull request changes no digest"),
    "safety-pattern": () => failed("safety-pattern", "the pattern is not one"),
  });
  const delivery = await mergeBumpWhenItemsPass(bothOn, 42, checks, command);
  expect(delivery).toMatchObject({ verdict: "held" });
  expect(
    delivery.verdict === "held" ? delivery.failed.map((r) => r.item) : [],
  ).toEqual(["diff-scope", "safety-pattern"]);
  expect(command.merge).not.toHaveBeenCalled();
});

test("issues no second merge command for the same head, because the pull request is already merged", async () => {
  const command = commandOf();
  const checks = checksWith();
  await mergeBumpWhenItemsPass(bothOn, 42, checks, command);
  expect(await mergeBumpWhenItemsPass(bothOn, 42, checks, command)).toEqual({
    verdict: "already-merged",
    pullRequest: 42,
  });
  expect(command.merge).toHaveBeenCalledTimes(1);
});

test("runs no check and issues no merge command while either flag is off", async () => {
  const offs = [
    {
      features: { "app-delivery": false, "app-delivery-bump-checklist": true },
    },
    {
      features: { "app-delivery": true, "app-delivery-bump-checklist": false },
    },
    {},
  ];
  for (const environment of offs) {
    const command = commandOf();
    const checks = checksWith();
    expect(
      await mergeBumpWhenItemsPass(environment, 42, checks, command),
    ).toEqual({ verdict: "off" });
    expect(command.isMerged).not.toHaveBeenCalled();
    expect(command.merge).not.toHaveBeenCalled();
    expect(checks["diff-scope"]).not.toHaveBeenCalled();
  }
});

test("names the refusal and keeps the bump open when the merge command fails", async () => {
  const command = commandOf();
  command.merge.mockRejectedValueOnce(
    new Error("harness judge merge 42 failed (1): the head moved"),
  );
  expect(
    await mergeBumpWhenItemsPass(bothOn, 42, checksWith(), command),
  ).toEqual({
    verdict: "refused",
    pullRequest: 42,
    reason: "harness judge merge 42 failed (1): the head moved",
  });
});
