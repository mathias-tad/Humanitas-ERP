import { describe, expect, it } from 'vitest';
import { certActions } from './useWithholdingCertificates';

const all = () => true;

describe('withholding certificate actions', () => {
  it('sends a confirmed certificate to MoR only with the E-invoicing module', () => {
    const confirmed = { state: 'confirmed', eims_status: 'ready', rrn: null } as const;
    expect(certActions(confirmed, all)).toEqual(['send', 'cancel']);
    expect(certActions({ ...confirmed, einvoicing_subscribed: true }, all)).toEqual(['send', 'cancel']);
    expect(certActions({ ...confirmed, einvoicing_subscribed: false }, all)).toEqual(['cancel']);
  });

  it('retries a refused one only with the module, and never once MoR gave an RRN', () => {
    const sent = { state: 'sent', eims_status: 'refused', rrn: null } as const;
    expect(certActions(sent, all)).toEqual(['retry', 'cancel']);
    expect(certActions({ ...sent, einvoicing_subscribed: false }, all)).toEqual(['cancel']);
    expect(certActions({ ...sent, rrn: 'RRN-1' }, all)).toEqual([]);
  });

  it('edits drafts whatever the module', () => {
    expect(certActions({ state: 'draft', eims_status: 'draft', rrn: null, einvoicing_subscribed: false }, all)).toEqual(['edit', 'confirm', 'delete']);
  });
});
