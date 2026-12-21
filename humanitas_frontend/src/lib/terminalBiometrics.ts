/**
 * What a biometric terminal can store: fingerprint, face and/or palm. Terminals report it
 * (bio_support: ZKTeco biodata types 1 fingerprint, 2/9 face, 6/8 palm); an administrator can
 * choose it instead (bio_kinds). A terminal only gets the fingerprints, faces and palms it takes.
 */
export type BiometricKind = "fingerprint" | "face" | "palm";

export const BIOMETRIC_KINDS: Array<{ kind: BiometricKind; label: string }> = [
  { kind: "fingerprint", label: "Fingerprint" },
  { kind: "face", label: "Face" },
  { kind: "palm", label: "Palm" },
];

const KIND_TYPES: Record<BiometricKind, number[]> = { fingerprint: [1], face: [2, 9], palm: [6, 8] };

export interface TerminalBioFields {
  bio_support?: { types?: number[] | null } | null;
  bio_kinds?: string[] | null;
}

/** The kinds the terminal reports it can store; null while it has not said. */
export function reportedKinds(device: TerminalBioFields): BiometricKind[] | null {
  const types = device.bio_support?.types;
  if (!Array.isArray(types)) return null;
  return BIOMETRIC_KINDS.map((k) => k.kind).filter((k) => KIND_TYPES[k].some((t) => types.includes(t)));
}

/** What the terminal takes: the administrator's choice, else what it reports; null = not known yet. */
export function terminalKinds(device: TerminalBioFields): BiometricKind[] | null {
  if (Array.isArray(device.bio_kinds)) {
    return BIOMETRIC_KINDS.map((k) => k.kind).filter((k) => device.bio_kinds!.includes(k));
  }
  return reportedKinds(device);
}

/** "Fingerprint, face and palm"; null when not known. */
export function kindsLabel(kinds: BiometricKind[] | null | undefined): string | null {
  if (!kinds) return null;
  if (!kinds.length) return "No fingerprint, face or palm";
  const words = kinds.map((k) => k as string);
  const text = words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0];
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The Devices list line: "Takes fingerprint and face" (chosen by an administrator or as reported). */
export function terminalTakesText(device: TerminalBioFields): string {
  const kinds = terminalKinds(device);
  if (!kinds) return "Biometrics not reported yet";
  const label = kindsLabel(kinds)!;
  const text = kinds.length ? `Takes ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label;
  return Array.isArray(device.bio_kinds) ? `${text} (set by an administrator)` : text;
}
