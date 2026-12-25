import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { EimsCertificatesPanel } from './EimsCertificatesPanel';
import EInvoicingLogPage from '@/pages/accounting/EInvoicingLogPage';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const cert = (over: Record<string, unknown>) => ({
  id: 'c1', status: 'active', origin: 'generated', key_bits: 2048, csr_pem: null, subject_tin: '0012345678', subject_system: 'SYS0000001',
  subject_org: 'Example Trading', subject_unit: 'Main', contact_email: 'contact@example.et', request_type: 'new',
  certificate_subject: 'C=ET, O=Example Trading, serialNumber=SYS0000001, CN=0012345678', certificate_issuer: 'INSA Issuing CA', certificate_serial: '1A2B',
  fingerprint_sha256: 'AB:CD:EF:01:23:45:67:89:AB:CD', valid_from: '2026-09-04', expires_at: '2026-12-03', installed_at: '2026-09-05', activated_at: '2026-09-05',
  retired_at: null, note: null, created_at: '2026-09-01T00:00:00Z', has_key: true, has_passphrase: false, days_left: -22, expired: true, ...over,
});
let overview: Record<string, unknown>;
const send = vi.fn();
const generate = vi.fn(async () => ({}));
const install = vi.fn(async () => ({ expires_at: '2027-12-03' }));
const activate = vi.fn(async () => ({}));
const logRows = [
  { id: 'l1', action: 'register', endpoint: '/v1/register', invoice_id: 'i1', payment_id: null, http_status: 200, mor_status: null, mor_code: null, success: true,
    message: 'Registered', duration_ms: 412, user_id: 'u1', created_at: '2026-12-24T10:00:00Z', invoice_name: 'INV/2026/00012', invoice_type: 'INV', irn: 'abc',
    customer_name: 'Abebe Trading', payment_name: null, rrn: null, buyer_name: 'Abebe Trading PLC', buyer_tin: '0001112223', document_type: 'INV', user_name: 'Sara',
    has_request: true, has_response: true },
  { id: 'l2', action: 'cancel', endpoint: '/v1/cancel', invoice_id: 'i2', payment_id: null, http_status: 400, mor_status: null, mor_code: 'CAN-01', success: false,
    message: 'Already cancelled', duration_ms: 90, user_id: null, created_at: '2026-12-24T11:00:00Z', invoice_name: 'CRE/2026/00003', invoice_type: 'CRE', irn: 'def',
    customer_name: 'Lucy', payment_name: null, rrn: null, buyer_name: null, buyer_tin: null, document_type: 'CRE', user_name: null, has_request: true, has_response: true },
];
let lastLogFilters: Record<string, unknown> = {};

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }), getAuthHeaders: () => ({}) }));
vi.mock('@/hooks/useEimsCertificates', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useEimsCertificates')>()),
  useEimsCertificates: () => ({ data: overview, isError: false }),
  useGenerateCertificateRequest: () => ({ mutateAsync: generate, isPending: false }),
  useSendToInsa: () => ({ mutateAsync: send, isPending: false }),
  useInstallCertificate: () => ({ mutateAsync: install, isPending: false }),
  useActivateCertificate: () => ({ mutateAsync: activate, isPending: false }),
  useEimsLog: (f: Record<string, unknown>) => { lastLogFilters = f; return { data: { data: logRows, meta: { page: 1, limit: 50, total: 2 }, actions: [{ action: 'register', n: 1 }, { action: 'cancel', n: 1 }] }, isLoading: false, isError: false, refetch: vi.fn() }; },
  useEimsLogEntry: (id: string | null) => ({ isLoading: false, isError: false, data: id ? { ...logRows[0], request: { BuyerDetails: { LegalName: 'Abebe Trading PLC', Tin: '0001112223' }, ValueDetails: { TotalValue: '115.00' } }, response: { irn: 'abc', statusCode: 200 } } : undefined }),
}));

const panel = () => render(<MemoryRouter><TooltipProvider><EimsCertificatesPanel canManage /></TooltipProvider></MemoryRouter>);
const details = {
  tin: '0012345678', system_number: 'SYS0000001', system_type: 'ERP', organization: 'Example Trading', department: 'Main', contact_name: 'Admin',
  contact_email: 'contact@example.et', contact_phone: '+251911', contact_address: 'Addis Ababa', software_supplier: 'Humanitas ERP', insa_email: 'ica@insa.gov.et',
};

describe('INSA certificates', () => {
  beforeEach(() => {
    send.mockReset(); generate.mockClear(); install.mockClear(); activate.mockClear();
    overview = {
      request_details: details, sender: { address: 'noreply@humanitas.et', configured: true, matches_contact: false },
      certificates: [
        cert({}),
        cert({ id: 'c2', status: 'pending', certificate_subject: null, certificate_serial: null, expires_at: null, days_left: null, expired: false, csr_pem: 'x', request_type: 'renewal', checks: [] }),
        cert({ id: 'c3', status: 'backup', certificate_serial: '0F0F', expires_at: '2027-02-01', days_left: 38, expired: false }),
      ],
      requests: [],
    };
  });

  it('says the certificate in use expired and that sending to MoR stopped', () => {
    panel();
    expect(screen.getByText(/Expired 22 days ago/)).toBeTruthy();
    expect(screen.getByText(/nothing can be sent to MoR until the renewed certificate is installed/)).toBeTruthy();
    expect(screen.getByText(/Certificate Renewal · waiting for INSA/)).toBeTruthy();
    expect(screen.getByText(/CN = 0012345678 \(TIN\), serialNumber = SYS0000001/)).toBeTruthy();
  });

  it('warns that INSA only answers mail from the contact email and gives the files to send by hand', async () => {
    send.mockResolvedValue({ sent: false, reason: 'Mail goes out from noreply@humanitas.et, but it must come from contact@example.et', to: 'ica@insa.gov.et', from: 'noreply@humanitas.et',
      subject: 'Certificate Renewal - E-Invoice Certificate - TIN 0012345678 - System SYS0000001', text: 'Dear INSA ICA Admin,', attachments: ['0012345678_SYS0000001_Request_Form.pdf', '0012345678_SYS0000001.csr'],
      request: { id: 'r1', certificate_id: 'c2', request_type: 'renewal', status: 'prepared' } });
    panel();
    expect(screen.getByText(/INSA only answers mail from contact@example.et/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Send to INSA/ }));
    await waitFor(() => expect(screen.getByText('Send this to INSA yourself')).toBeTruthy());
    expect(send).toHaveBeenCalledWith({ id: 'c2', request_type: undefined });
    expect((screen.getByLabelText('Subject') as HTMLInputElement).value).toMatch(/^Certificate Renewal - /);
    expect(screen.getByRole('button', { name: /0012345678_SYS0000001\.csr/ })).toBeTruthy();
  });

  it('refuses a pasted file with a private key and installs a certificate', async () => {
    panel();
    fireEvent.click(screen.getByRole('button', { name: /Install INSA's certificate/ }));
    const area = screen.getByLabelText('Certificate (PEM)');
    fireEvent.change(area, { target: { value: '-----BEGIN CERTIFICATE-----\nAAA\n-----END CERTIFICATE-----\n-----BEGIN PRIVATE KEY-----' } });
    expect(screen.getByText(/contains a private key/)).toBeTruthy();
    const ok = screen.getByRole('button', { name: /Check and install/ }) as HTMLButtonElement;
    expect(ok.disabled).toBe(true);
    fireEvent.change(area, { target: { value: '-----BEGIN CERTIFICATE-----\nAAA\n-----END CERTIFICATE-----' } });
    expect(ok.disabled).toBe(false);
    fireEvent.click(ok);
    await waitFor(() => expect(install).toHaveBeenCalledWith({ id: 'c2', certificate_pem: '-----BEGIN CERTIFICATE-----\nAAA\n-----END CERTIFICATE-----' }));
  });

  it('switches back to a backup that is still valid', async () => {
    panel();
    fireEvent.click(screen.getByRole('button', { name: 'Use this certificate again' }));
    fireEvent.click(await screen.findByRole('button', { name: /Use it/ }));
    await waitFor(() => expect(activate).toHaveBeenCalledWith('c3'));
  });

  it('generates a renewal with the saved details', async () => {
    panel();
    fireEvent.click(screen.getByRole('button', { name: /Request a renewal/ }));
    const dialog = await screen.findByRole('dialog');
    expect((within(dialog).getByLabelText(/Contact email/) as HTMLInputElement).value).toBe('contact@example.et');
    fireEvent.click(within(dialog).getByRole('button', { name: /Generate/ }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(expect.objectContaining({ request_type: 'renewal', contact_email: 'contact@example.et', organization: 'Example Trading' })));
  });
});

describe('E-invoicing log', () => {
  it('lists every MoR exchange with the customer and opens the payloads sent and received', async () => {
    render(<MemoryRouter><TooltipProvider><EInvoicingLogPage /></TooltipProvider></MemoryRouter>);
    expect(screen.getByText('Abebe Trading PLC')).toBeTruthy();
    expect(screen.getByText('TIN 0001112223')).toBeTruthy();
    expect(screen.getByText('CAN-01')).toBeTruthy();
    expect(screen.getByText('Credit note')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'Abebe' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(lastLogFilters.search).toBe('Abebe'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Show the payloads' })[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/"TotalValue": "115.00"/)).toBeTruthy();
    expect(within(dialog).getByRole('tab', { name: 'Received from MoR' })).toBeTruthy();
  });
});
