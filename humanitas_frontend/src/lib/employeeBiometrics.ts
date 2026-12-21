/**
 * What an employee has registered on the biometric terminals, from
 * GET /biometric-devices/users/:id/biometric-status. One entry per method, in the order the
 * employee detail page (web and mobile) shows them.
 */
export type EnrollmentKey = "fingerprint" | "palm" | "face" | "card";

export interface EnrollmentMethod {
  key: EnrollmentKey;
  label: string;
  enrolled: boolean;
  detail: string;
}

export interface BiometricStatus {
  biometricPin?: string | null;
  hasFingerprint?: boolean;
  hasFace?: boolean;
  hasPalm?: boolean;
  hasCard?: boolean;
  cardNumber?: string | null;
  templatesSummary?: { fingerprints?: number; faces?: number; palms?: number };
  deviceRegistrations?: Array<Record<string, unknown>>;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function enrollmentMethods(status: BiometricStatus | null | undefined): EnrollmentMethod[] {
  const s = status ?? {};
  const t = s.templatesSummary ?? {};
  const fingers = Number(t.fingerprints ?? 0);
  const palms = Number(t.palms ?? 0);
  const faces = Number(t.faces ?? 0);
  return [
    {
      key: "fingerprint",
      label: "Fingerprint",
      enrolled: Boolean(s.hasFingerprint) || fingers > 0,
      detail: fingers > 0 ? plural(fingers, "finger registered", "fingers registered") : s.hasFingerprint ? "Registered" : "Not registered",
    },
    {
      key: "palm",
      label: "Palm",
      enrolled: Boolean(s.hasPalm) || palms > 0,
      detail: palms > 0 ? plural(palms, "palm registered", "palms registered") : s.hasPalm ? "Registered" : "Not registered",
    },
    {
      key: "face",
      label: "Face",
      enrolled: Boolean(s.hasFace) || faces > 0,
      detail: faces > 0 || s.hasFace ? "Registered" : "Not registered",
    },
    {
      key: "card",
      label: "Card",
      enrolled: Boolean(s.hasCard) || Boolean(s.cardNumber),
      detail: s.cardNumber ? `Card ${s.cardNumber}` : s.hasCard ? "Registered" : "No card",
    },
  ];
}

/** Biometric ID as typed by HR: 1 to 9 digits, leading zeros dropped; null when not valid. */
export function cleanBiometricId(value: string): string | null {
  const raw = value.trim();
  if (!/^[0-9]{1,9}$/.test(raw)) return null;
  const n = String(Number(raw));
  return n === "0" ? null : n;
}

/** Fingerprints, faces and palms sent to one terminal (biometric-status deviceRegistrations[].templates). */
export interface TerminalTemplates {
  loaded?: number;
  waiting?: number;
  failed?: number;
  skipped?: number;
  reasons?: string[];
}

/** One line for a terminal: what of the employee's fingerprints/face/palm it holds; null when nothing was sent. */
export function terminalTemplatesLine(t: TerminalTemplates | null | undefined): { text: string; tone: "ok" | "wait" | "bad" } | null {
  if (!t) return null;
  const loaded = Number(t.loaded ?? 0);
  const waiting = Number(t.waiting ?? 0);
  const failed = Number(t.failed ?? 0) + Number(t.skipped ?? 0);
  if (loaded + waiting + failed === 0) return null;
  const parts: string[] = [];
  if (loaded) parts.push(`${loaded} loaded`);
  if (waiting) parts.push(`${waiting} on the way`);
  if (failed) parts.push(`${failed} to enroll on this terminal`);
  return { text: `Fingerprint / face / palm: ${parts.join(", ")}`, tone: failed ? "bad" : waiting ? "wait" : "ok" };
}
