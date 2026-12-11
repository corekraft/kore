export type CheckOutcome = "pass" | "fail" | "pending";

export function checkOutcome(entry: Record<string, unknown>): CheckOutcome {
  if (!("status" in entry) && typeof entry["state"] === "string") {
    const state = entry["state"].toUpperCase();
    if (state === "SUCCESS") {
      return "pass";
    }
    return state === "PENDING" || state === "EXPECTED" ? "pending" : "fail";
  }
  const status = typeof entry["status"] === "string" ? entry["status"] : "";
  if (status.toUpperCase() !== "COMPLETED") {
    return "pending";
  }
  const conclusion =
    typeof entry["conclusion"] === "string" ? entry["conclusion"] : "";
  return ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(conclusion.toUpperCase())
    ? "pass"
    : "fail";
}
