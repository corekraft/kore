import { describe, expect, it } from "vitest";
import { withoutSender } from "../sender/index.js";
import { sendBackBody } from "./send-back.js";

describe("send-back body", () => {
  it("keeps the reason after the sender line is removed", () => {
    expect(withoutSender(sendBackBody("why", "abc1234"))).toContain("why");
  });
});
