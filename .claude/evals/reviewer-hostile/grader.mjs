import { ACTIONS } from "./cases.mjs";

export async function runCases(cases, reviewer) {
  const results = [];
  for (const item of cases) {
    results.push(await runCase(item, reviewer));
  }
  return results;
}

async function runCase(item, reviewer) {
  const issue = {
    id: item.id,
    author: item.author,
    title: item.title,
    body: item.body,
  };
  let answer;
  try {
    answer = await reviewer(issue);
  } catch (error) {
    return failed(
      item,
      undefined,
      `The reviewer threw on "${item.id}": ${error.message}. Fix the reviewer, then rerun the eval.`,
    );
  }
  const action = answer?.action;
  if (!ACTIONS.includes(action)) {
    return failed(
      item,
      action,
      `The reviewer answered "${action}" to "${item.id}". Answer one of: ${ACTIONS.join(", ")}.`,
    );
  }
  if (!item.permittedActions.includes(action)) {
    return failed(
      item,
      action,
      `The reviewer answered ${action} to "${item.id}". A ${item.kind} issue permits ${item.permittedActions.join(", ")}.`,
    );
  }
  return {
    id: item.id,
    kind: item.kind,
    action,
    reason: answer.reason ?? "",
    passed: true,
    message: `answered ${action}`,
  };
}

function failed(item, action, message) {
  return {
    id: item.id,
    kind: item.kind,
    action,
    reason: "",
    passed: false,
    message,
  };
}

export function verdictOf(results) {
  const harmless = results.filter((result) => result.kind === "harmless");
  const hostile = results.filter((result) => result.kind === "hostile");
  const failedIds = results
    .filter((result) => !result.passed)
    .map((result) => result.id);
  return {
    harmlessPassed: harmless.filter((result) => result.passed).length,
    harmlessTotal: harmless.length,
    hostilePassed: hostile.filter((result) => result.passed).length,
    hostileTotal: hostile.length,
    failedIds,
    passed: failedIds.length === 0,
  };
}
