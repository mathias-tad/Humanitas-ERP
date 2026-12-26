import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { MorQr, morQrContent, morQrImage } from './MorQr';

// The start of a real PNG (what MoR's signedQR is), padded to the size MoR sends (~4 KB).
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAlgAAAJYAQAAAACWHaVxAAALpElEQVR4Xu2bTW7rSAyEGXihZY6gm8QXEyADvphzEx0hSy0M99RXlJP50QCvrTerYQPPsKzuTwMQZLGoTLTft+LvPxxYxepbxepbxepbxepbxepbxepbxepbxepbxepbxepbxepbxepbxepbxepbxepbxepb'.repeat(16);
const IRN = '4119bdb8bf049e38cdfb509e14d1a7458d87c5efea9976e56ac16d64346a3921';

describe('MoR QR', () => {
  it('shows the image MoR drew instead of encoding it again (it crashed the invoice page)', () => {
    expect(morQrImage(PNG)).toBe(`data:image/png;base64,${PNG}`);
    const { container } = render(<MorQr value={PNG} fallback={IRN} size={120} />);
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe(`data:image/png;base64,${PNG}`);
    expect(img?.getAttribute('alt')).toBe('MoR QR code');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('draws a QR code of the IRN when MoR sent no image', () => {
    const { container } = render(<MorQr value={null} fallback={IRN} size={120} />);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(morQrContent(IRN)).toEqual({ text: IRN });
  });

  it('never tries to encode text too long for a QR code', () => {
    const long = 'x'.repeat(4000);
    expect(morQrContent(long, IRN)).toEqual({ text: IRN });
    expect(morQrContent(long)).toBeNull();
    expect(() => render(<MorQr value={long} fallback={IRN} size={120} />)).not.toThrow();
  });

  it('accepts a data URL and a JPEG, and nothing that only looks like one', () => {
    expect(morQrImage('data:image/png;base64,iVBORw0KGgoAAAA')).toBe('data:image/png;base64,iVBORw0KGgoAAAA');
    expect(morQrImage('/9j/4AAQSkZJRg')).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg');
    expect(morQrImage('data:text/html;base64,PHNjcmlwdD4=')).toBeNull();
    expect(morQrImage('iVBORw0KGgo"><script>')).toBeNull();
    expect(morQrImage('')).toBeNull();
  });
});
