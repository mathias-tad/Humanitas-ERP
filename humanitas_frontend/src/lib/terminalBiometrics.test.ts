import { describe, expect, it } from "vitest";
import { kindsLabel, reportedKinds, terminalKinds, terminalTakesText } from "./terminalBiometrics";

describe("what a terminal can store", () => {
  it("reads what the terminal reports", () => {
    expect(reportedKinds({ bio_support: { types: [1, 8, 9] } })).toEqual(["fingerprint", "face", "palm"]);
    expect(reportedKinds({ bio_support: { types: [1] } })).toEqual(["fingerprint"]);
    expect(reportedKinds({ bio_support: { types: [2] } })).toEqual(["face"]);
    expect(reportedKinds({})).toBeNull();
  });

  it("an administrator's choice wins", () => {
    expect(terminalKinds({ bio_support: { types: [1, 9] }, bio_kinds: ["fingerprint"] })).toEqual(["fingerprint"]);
    expect(terminalKinds({ bio_kinds: [] })).toEqual([]);
  });

  it("says it in words", () => {
    expect(kindsLabel(["fingerprint", "face", "palm"])).toBe("Fingerprint, face and palm");
    expect(kindsLabel(null)).toBeNull();
    expect(terminalTakesText({ bio_support: { types: [1, 9] } })).toBe("Takes fingerprint and face");
    expect(terminalTakesText({ bio_kinds: ["face"] })).toBe("Takes face (set by an administrator)");
    expect(terminalTakesText({ bio_support: { types: [] } })).toBe("No fingerprint, face or palm");
    expect(terminalTakesText({})).toBe("Biometrics not reported yet");
  });
});
