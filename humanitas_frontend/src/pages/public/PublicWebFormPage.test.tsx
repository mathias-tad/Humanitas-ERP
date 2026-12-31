import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PublicWebFormPage from './PublicWebFormPage';

const FORM = {
  id: 'f1', name: 'Contact us', captcha: 'none', redirect_url: null, thank_you: 'Thanks, we will call you', honeypot_field: 'website_url',
  fields: [
    { name: 'full_name', label: 'Full name', type: 'text', required: true },
    { name: 'email', label: 'Email', type: 'email', required: true },
  ],
};

const page = () => render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={['/form/acme/tok123']}>
      <Routes><Route path="/form/:tenantSlug/:token" element={<PublicWebFormPage />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);

describe('Public web form', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the form, sends the fields with the empty honeypot, and thanks the visitor', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return new Response(JSON.stringify({ success: true, message: 'Thanks, we will call you' }), { status: 201 });
      expect(url).toContain('/public/crm/form/acme/tok123');
      return new Response(JSON.stringify(FORM), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    page();
    fireEvent.change(await screen.findByLabelText('Full name *'), { target: { value: 'Abebe' } });
    fireEvent.change(screen.getByLabelText('Email *'), { target: { value: 'a@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Send/ }));
    expect(await screen.findByText('Thanks, we will call you')).toBeTruthy();
    const post = fetchMock.mock.calls.find((c) => c[1]?.method === 'POST')!;
    expect(String(post[0])).toContain('/tok123/submit');
    expect(JSON.parse(String(post[1]!.body))).toEqual({ full_name: 'Abebe', email: 'a@example.com', website_url: '' });
  });

  it('says when the form is not available', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    page();
    await waitFor(() => expect(screen.getByText('This form is not available.')).toBeTruthy());
  });
});
