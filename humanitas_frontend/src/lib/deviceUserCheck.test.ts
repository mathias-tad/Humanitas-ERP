import { describe, expect, it } from "vitest";
import { userCheckText } from "./deviceSyncQueue";

describe("device user check", () => {
  it("says what the last check of the device's users found", () => {
    expect(userCheckText(null)).toBe("Not checked yet");
    expect(userCheckText({ state: "sent", at: null, missing: null, reason: null })).toBe("Checking the employees on the device");
    expect(userCheckText({ state: "done", at: null, missing: 0, reason: null })).toBe("All synced employees are on the device");
    expect(userCheckText({ state: "done", at: null, missing: 2, reason: null })).toBe("2 deleted on the device, sent again");
    expect(userCheckText({ state: "failed", at: null, missing: null, reason: "The terminal timed out" })).toBe("Check failed: The terminal timed out");
    expect(userCheckText({ state: "done", at: null, missing: null, reason: "The answer was incomplete; checked again later" }))
      .toBe("The answer was incomplete; checked again later");
  });
});
