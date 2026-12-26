import type { CSSProperties } from 'react';
import { QRCodeSVG } from 'qrcode.react';

/**
 * MoR's QR for a registered document. MoR answers with `signedQR`: the QR already drawn, as a
 * base64 PNG ("iVBORw0KGgo…"). That image is shown as it is; encoding it into a new QR fails
 * ("RangeError: Data too long") and broke the invoice page. Without MoR's image the QR carries
 * the IRN (or RRN). Anything else that would not fit a QR falls back to the IRN too.
 */
const PNG = /^iVBORw0KGgo[A-Za-z0-9+/=\s]+$/;
const JPEG = /^\/9j\/[A-Za-z0-9+/=\s]+$/;
const DATA_URL = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=\s]+$/;
/** A QR code holds at most ~2,300 characters at level M; a shorter limit keeps it scannable. */
const MAX_QR_TEXT = 1000;

/** The image MoR drew, as a data URL, or null when the value is not an image. */
export function morQrImage(value: string | null | undefined): string | null {
  const v = (value ?? '').trim();
  if (!v) return null;
  if (DATA_URL.test(v)) return v.replace(/\s+/g, '');
  if (PNG.test(v)) return `data:image/png;base64,${v.replace(/\s+/g, '')}`;
  if (JPEG.test(v)) return `data:image/jpeg;base64,${v.replace(/\s+/g, '')}`;
  return null;
}

/** What to draw: MoR's image, else text for a QR code (the value, or the IRN when it is too long), else nothing. */
export function morQrContent(value: string | null | undefined, fallback?: string | null): { image: string } | { text: string } | null {
  const image = morQrImage(value);
  if (image) return { image };
  const text = (value ?? '').trim();
  if (text && text.length <= MAX_QR_TEXT) return { text };
  const alt = (fallback ?? '').trim();
  return alt && alt.length <= MAX_QR_TEXT ? { text: alt } : null;
}

export function MorQr({ value, fallback, size, label = 'MoR QR code', style }: {
  value: string | null | undefined; fallback?: string | null; size: number; label?: string; style?: CSSProperties;
}) {
  const c = morQrContent(value, fallback);
  if (!c) return null;
  if ('image' in c) return <img src={c.image} alt={label} width={size} height={size} style={{ width: size, height: size, imageRendering: 'pixelated', ...style }} />;
  return <QRCodeSVG value={c.text} size={size} level="M" style={style} aria-label={label} />;
}
