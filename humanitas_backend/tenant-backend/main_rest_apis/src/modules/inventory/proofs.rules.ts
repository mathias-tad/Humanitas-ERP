/** Proof of delivery (featureslist §4 "Proof of Delivery (POD) capture"). Pure rules, tested. */

export const MAX_PROOF_PHOTOS = 3;
export const MAX_SIGNATURE_BYTES = 512 * 1024;
export const MAX_PROOF_PHOTO_BYTES = 5 * 1024 * 1024;

/** The step whose goods are handed to the customer: a one-step delivery or the Ship step. */
export function takesProof(t: { transfer_type: string; step?: string | null; state?: string | null }): string | null {
  if (t.transfer_type !== 'delivery' || (t.step && t.step !== 'ship')) return 'Proof of delivery is taken on deliveries to customers (or their Ship step)';
  if (t.state === 'cancelled') return 'This delivery was cancelled';
  if (t.state === 'draft' || t.state === 'waiting') return 'This delivery has not left yet';
  return null;
}

/** A latitude/longitude pair, or nulls when missing or out of range. */
export function cleanPosition(lat: unknown, lng: unknown): { latitude: number | null; longitude: number | null } {
  const a = lat === undefined || lat === null || lat === '' ? NaN : Number(lat);
  const b = lng === undefined || lng === null || lng === '' ? NaN : Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return { latitude: null, longitude: null };
  return { latitude: Math.round(a * 1e6) / 1e6, longitude: Math.round(b * 1e6) / 1e6 };
}
