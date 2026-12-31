import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { SendToCustomerDialog } from './SendToCustomerDialog';
import CustomerMessagesPage from '@/pages/settings/CustomerMessagesPage';
import SmsSettingsPage from '@/pages/settings/SmsSettingsPage';
import PublicDocumentPage from '@/pages/public/PublicDocumentPage';
import { phoneLooksValid } from '@/pages/pos/POSTerminal';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const send = vi.fn();
const makeLink = vi.fn(async (_id: string) => ({ id: 'l1', url: 'https://erp.example.et/d/acme/T', views: 0 }));
const revoke = vi.fn(async (_id: string) => ({}));
const saveSettings = vi.fn(async (_b: unknown) => ({}));
const saveSms = vi.fn(async (b: unknown, _scope?: unknown) => ({ ...sms, ...(b as object) }));
const testSms = vi.fn(async (_to: string) => ({ status: 'sent', to: '+251911234567', error: null }));
let sharing: any;
let publicDoc: any;
const sms = {
  enabled: false, provider: 'afromessage', provider_label: 'AfroMessage',
  providers: [{ value: 'afromessage', label: 'AfroMessage' }, { value: 'geezsms', label: 'GeezSMS' }, { value: 'twilio', label: 'Twilio' }, { value: 'http', label: 'Other HTTP gateway' }],
  has_token: true, sender: 'ACME', identifier: null, account_sid: null, api_url: null, http_method: null, auth_header: null, body_template: null, callback_url: null,
  daily_limit: 500, sent_today: 3, problem: null, ready: false, encryption_available: true, updated_at: null,
};
const events = [
  { event: 'invoice_posted', label: 'Invoice', when: 'An invoice is posted.', default_sms_text: '{company}: invoice {number} for {amount} {currency}. {link}', email: true, sms: true, sms_text: '{company}: invoice {number} for {amount} {currency}. {link}' },
  { event: 'pos_sale', label: 'POS sale', when: 'A POS sale.', default_sms_text: 'x', email: true, sms: false, sms_text: 'x' },
];

// Stable objects, as react-query returns them.
const cmSettings = { data: { auto_send: false, auto_send_since: null, link_days: 365, sms_ready: false, email_ready: true, placeholders: ['company', 'number', 'amount', 'currency', 'link'], events }, isError: false };
const smsQuery = { data: sms, isError: false };
const clearSms = vi.fn(async () => ({}));
const scopes = {
  default: { provider: 'afromessage', provider_label: 'AfroMessage', sender: 'ACME', enabled: true, ready: true, problem: null }, can_edit_default: true,
  companies: [
    { id: 'co-a', name: 'Alpha', own: false, uses: 'default', gateway: null,
      branches: [{ id: 'br-a1', name: 'Bole', company_id: 'co-a', own: true, uses: 'branch', gateway: { provider: 'geezsms', provider_label: 'GeezSMS', sender: 'BOLE', enabled: false, ready: false, problem: null } }] },
    { id: 'co-b', name: 'Beta', own: false, uses: 'default', gateway: null, branches: [] },
  ],
  branches: [],
};
const companyQuery = { data: { ...sms, enabled: false, has_token: false, own: false, scope: { level: 'company', company_id: 'co-a', branch_id: null, company_name: 'Alpha', branch_name: null },
  uses: { level: 'default', label: 'the default gateway', provider: 'afromessage', provider_label: 'AfroMessage', sender: 'ACME', enabled: true, ready: true, problem: null } }, isError: false };
const branchQuery = { data: { ...sms, provider: 'geezsms', provider_label: 'GeezSMS', sender: 'BOLE', own: true, uses: null,
  scope: { level: 'branch', company_id: 'co-a', branch_id: 'br-a1', company_name: 'Alpha', branch_name: 'Bole' } }, isError: false };

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }), getAuthHeaders: () => ({}) }));
vi.mock('@/hooks/useCustomerMessages', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useCustomerMessages')>()),
  useSharing: () => ({ data: sharing, isLoading: false, isError: false }),
  useShareLink: () => ({ mutateAsync: makeLink, isPending: false }),
  useSendToCustomer: () => ({ mutateAsync: send, isPending: false }),
  useRevokeLink: () => ({ mutateAsync: revoke, isPending: false }),
  useCustomerMessageSettings: () => cmSettings,
  useSaveCustomerMessageSettings: () => ({ mutateAsync: saveSettings, isPending: false }),
  useCustomerMessageLog: () => ({ data: { data: [], meta: { page: 1, limit: 25, total: 0 } } }),
  useSmsSettings: (scope: { company_id?: string; branch_id?: string } = {}) => (scope.company_id ? companyQuery : scope.branch_id ? branchQuery : smsQuery),
  useSmsScopes: () => ({ data: scopes }),
  useClearSmsSettings: () => ({ mutateAsync: clearSms, isPending: false }),
  useSaveSmsSettings: (scope: unknown) => ({ mutateAsync: (b: unknown) => saveSms(b, scope), isPending: false }),
  useTestSms: () => ({ mutateAsync: testSms, isPending: false, data: undefined }),
  useSmsLog: () => ({ data: { data: [{ id: 's1', created_at: '2026-12-25T10:00:00Z', to_phone: '+251911234567', body: 'Example Trading: invoice INV/1', segments: 1, encoding: 'GSM-7', purpose: 'customer_message', status: 'failed', provider: 'afromessage', provider_message_id: null, http_status: 200, error: 'Low balance', duration_ms: 120, user_name: null }], meta: { page: 1, limit: 25, total: 1 } } }),
  usePublicDocument: () => publicDoc,
}));

const wrap = (ui: React.ReactNode) => render(<MemoryRouter><TooltipProvider>{ui}</TooltipProvider></MemoryRouter>);

describe('Send to customer', () => {
  beforeEach(() => {
    send.mockReset();
    sharing = { links: [{ id: 'l1', kind: 'invoice', url: 'https://erp.example.et/d/acme/T', views: 2, expires_at: '2027-12-25', revoked_at: null, last_viewed_at: null, created_at: '' }],
      messages: [], recipients: { email: 'abebe@example.et', phone: '+251911223344' } };
  });

  it('sends by email and SMS when the customer has both, to the numbers shown', async () => {
    send.mockResolvedValue({ results: [{ channel: 'email', status: 'sent', recipient: 'abebe@example.et', error: null }, { channel: 'sms', status: 'sent', recipient: '+251911223344', error: null }] });
    const onOpen = vi.fn();
    wrap(<SendToCustomerDialog kind="invoice" id="i1" label="invoice INV/1" open canSend onOpenChange={onOpen} />);
    expect((screen.getByLabelText('Email address') as HTMLInputElement).value).toBe('abebe@example.et');
    expect((screen.getByLabelText('Mobile number') as HTMLInputElement).value).toBe('+251911223344');
    expect(screen.getByText(/Opened 2 times/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ id: 'i1', email: true, sms: true, to_email: 'abebe@example.et', to_phone: '+251911223344' }));
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith(false));
  });

  it('offers only what the customer has, and withdraws a link', async () => {
    sharing = { ...sharing, recipients: { email: null, phone: '+251911223344' } };
    wrap(<SendToCustomerDialog kind="payment" id="p1" label="receipt R1" open canSend onOpenChange={() => {}} />);
    expect((screen.getByRole('checkbox', { name: 'By email' }) as HTMLButtonElement).getAttribute('data-state')).toBe('unchecked');
    expect((screen.getByRole('checkbox', { name: 'By SMS' }) as HTMLButtonElement).getAttribute('data-state')).toBe('checked');
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw the link' }));
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('l1'));
  });

  it('makes a link when there is none', async () => {
    sharing = { links: [], messages: [], recipients: { email: null, phone: null } };
    wrap(<SendToCustomerDialog kind="invoice" id="i1" label="invoice INV/1" open canSend onOpenChange={() => {}} />);
    expect(screen.getByText(/has no email or mobile number/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Make link/ }));
    await waitFor(() => expect(makeLink).toHaveBeenCalledWith('i1'));
  });
});

describe('Customer messages settings', () => {
  it('previews the SMS with sample values, counts SMS, and saves every event', async () => {
    wrap(<CustomerMessagesPage />);
    expect(screen.getByText('Example Trading: invoice INV/2026/00012 for 1,150.00 ETB. https://erp.example.et/d/acme/Xk3…')).toBeTruthy();
    expect(screen.getByText('SMS off')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'POS sale by SMS' }));
    fireEvent.click(screen.getByRole('button', { name: /Save/ }));
    await waitFor(() => expect(saveSettings).toHaveBeenCalled());
    const body = saveSettings.mock.calls[0][0] as any;
    expect(body.events.pos_sale.sms).toBe(true);
    expect(body.link_days).toBe(365);
    expect(body.auto_send).toBe(false);
  });
});

describe('SMS settings', () => {
  it('keeps the saved token when left empty, sends a test, and shows refusals', async () => {
    wrap(<SmsSettingsPage />);
    expect(screen.getByText('3 of 500 sent today')).toBeTruthy();
    expect(screen.getByText('Low balance')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'SMS on' }));
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(saveSms).toHaveBeenCalled());
    const body = saveSms.mock.calls[0][0] as any;
    expect(body.enabled).toBe(true);
    expect(body).not.toHaveProperty('token');
    fireEvent.change(screen.getByLabelText(/API token/), { target: { value: 'NEW-TOKEN' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect((saveSms.mock.calls[1][0] as any).token).toBe('NEW-TOKEN'));
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '0911234567' } });
    fireEvent.click(screen.getByRole('button', { name: /Send test SMS/ }));
    await waitFor(() => expect(testSms).toHaveBeenCalledWith('0911234567'));
  });

  it('lists which gateway each company and branch uses, and sets up a company\'s own', async () => {
    saveSms.mockClear();
    wrap(<SmsSettingsPage />);
    expect(screen.getByText('Alpha / Bole')).toBeTruthy();
    expect(screen.getByText('Own gateway')).toBeTruthy();
    fireEvent.click(screen.getByText('Alpha'));
    expect(await screen.findByText(/To give it its own provider/)).toBeTruthy();
    expect(screen.getByText('Alpha: own gateway')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Use the gateway above/ })).toBeNull();
    fireEvent.change(screen.getByLabelText(/API token/), { target: { value: 'ALPHA-TOKEN' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(saveSms).toHaveBeenCalled());
    expect(saveSms.mock.calls[0][1]).toEqual({ company_id: 'co-a' });
    expect((saveSms.mock.calls[0][0] as any).token).toBe('ALPHA-TOKEN');
  });

  it('a branch with its own gateway can go back to the one above it', async () => {
    clearSms.mockClear();
    wrap(<SmsSettingsPage />);
    fireEvent.click(screen.getByText('Alpha / Bole'));
    fireEvent.click(await screen.findByRole('button', { name: /Use the gateway above/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(clearSms).toHaveBeenCalled());
  });
});

describe('Public document page', () => {
  const at = () => render(<MemoryRouter initialEntries={['/d/acme/T']}><Routes><Route path="/d/:tenant/:token" element={<PublicDocumentPage />} /></Routes></MemoryRouter>);
  it('says why a link does not open', () => {
    publicDoc = { isLoading: false, isError: true, error: new Error('This link has been withdrawn. Ask the sender for a new one.') };
    at();
    expect(screen.getByText('This link has been withdrawn. Ask the sender for a new one.')).toBeTruthy();
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
  });
  it('shows a receipt with its invoice and a print button', () => {
    const invoice = { id: 'i1', name: 'INV/2026/00001', document_type: 'INV', state: 'posted', transaction_type: 'B2C', currency: 'ETB', amount_total: '1150', amount_vat_withheld: '0', lines: [], payments: [], customer_name: 'Abebe', irn: 'abc', invoice_date: '2026-12-25' };
    publicDoc = { isLoading: false, isError: false, data: { kind: 'payment', expires_at: '2027-12-25', document: { payment: { name: 'RCT/00001', amount: '1150', state: 'posted', payment_date: '2026-12-25', previously_paid: '0', remaining_amount: '0', rrn: 'r1' }, invoice, seller: { legal_name: 'Example Trading', tin: '0012345678' } } } };
    at();
    expect(screen.getByText(/Your receipt and its invoice/)).toBeTruthy();
    expect(screen.getAllByText(/RCT\/00001/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/INV\/2026\/00001/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Print or save as PDF/ })).toBeTruthy();
  });
});

describe('POS phone', () => {
  it('accepts mobiles and refuses landlines and junk', () => {
    expect(['0911 234 567', '0711-234-567', '+251911234567', '251911234567', '911234567', '+14155550100'].map(phoneLooksValid)).toEqual([true, true, true, true, true, true]);
    expect(['0116123456', '12345', 'abc', '+2511161234'].map(phoneLooksValid)).toEqual([false, false, false, false]);
  });
});
