import { describe, expect, it } from "vitest";
import { biometricProtocolLabel } from "./biometricProtocol";

describe("biometric device protocol label", () => {
  it("names ADMS devices by the push protocol they speak", () => {
    expect(biometricProtocolLabel({ protocol: "adms", push_version: "3.1.2", push_device_type: "acc" })).toBe("ADMS · Security PUSH 3.1.2");
    expect(biometricProtocolLabel({ protocol: "adms", push_version: "2.4.1", push_device_type: "att" })).toBe("ADMS · PUSH 2.4.1");
    expect(biometricProtocolLabel({ protocol: "adms" })).toBe("ADMS · PUSH");
  });

  it("names the TCP protocol plainly", () => {
    expect(biometricProtocolLabel({ protocol: "zkteco" })).toBe("ZK TCP 4370");
    expect(biometricProtocolLabel({ protocol: null })).toBe("—");
  });
});
