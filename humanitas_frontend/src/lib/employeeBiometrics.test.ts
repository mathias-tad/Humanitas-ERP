import { describe, expect, it } from "vitest";
import { cleanBiometricId, enrollmentMethods } from "./employeeBiometrics";
import { terminalTemplatesLine } from "./employeeBiometrics";

describe("employee biometrics", () => {
  it("lists fingerprint, palm, face and card with what is registered", () => {
    const methods = enrollmentMethods({
      hasFingerprint: true,
      hasFace: false,
      hasPalm: false,
      hasCard: true,
      cardNumber: "0012345",
      templatesSummary: { fingerprints: 2, faces: 0, palms: 0 },
    });
    expect(methods.map((m) => [m.key, m.enrolled, m.detail])).toEqual([
      ["fingerprint", true, "2 fingers registered"],
      ["palm", false, "Not registered"],
      ["face", false, "Not registered"],
      ["card", true, "Card 0012345"],
    ]);
  });

  it("treats a registered template as enrolled even when the flag is not set yet", () => {
    const methods = enrollmentMethods({ templatesSummary: { palms: 1, faces: 1 } });
    expect(methods.find((m) => m.key === "palm")).toEqual(expect.objectContaining({ enrolled: true, detail: "1 palm registered" }));
    expect(methods.find((m) => m.key === "face")?.enrolled).toBe(true);
    expect(enrollmentMethods(null).every((m) => !m.enrolled)).toBe(true);
  });

  it("accepts a Biometric ID of 1 to 9 digits", () => {
    expect(cleanBiometricId(" 007 ")).toBe("7");
    expect(cleanBiometricId("123456789")).toBe("123456789");
    for (const bad of ["", "0", "A1", "1234567890", "1.5"]) expect(cleanBiometricId(bad)).toBeNull();
  });
});

describe("terminalTemplatesLine", () => {
  it("says what of the fingerprints, face and palm a terminal holds", () => {
    expect(terminalTemplatesLine(undefined)).toBeNull();
    expect(terminalTemplatesLine({ loaded: 0, waiting: 0, failed: 0, skipped: 0 })).toBeNull();
    expect(terminalTemplatesLine({ loaded: 2 })).toEqual({ text: "Fingerprint / face / palm: 2 loaded", tone: "ok" });
    expect(terminalTemplatesLine({ loaded: 1, waiting: 1 })).toEqual({ text: "Fingerprint / face / palm: 1 loaded, 1 on the way", tone: "wait" });
    expect(terminalTemplatesLine({ loaded: 1, failed: 1, skipped: 1 })).toEqual({ text: "Fingerprint / face / palm: 1 loaded, 2 to enroll on this terminal", tone: "bad" });
  });
});
