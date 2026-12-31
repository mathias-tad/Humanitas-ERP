import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, FileX2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { API_BASE_URL } from '@/config/api.config';

interface PublicField { name: string; label: string; type: 'text' | 'email' | 'phone' | 'textarea' | 'select'; required: boolean; options?: string[] }
interface PublicForm { id: string; name: string; fields: PublicField[]; captcha: string | null; redirect_url: string | null; thank_you: string | null; honeypot_field: string | null }

declare global {
  interface Window { turnstile?: { render: (el: HTMLElement, o: { sitekey: string; callback: (t: string) => void }) => void } }
}

const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? '';

/**
 * A CRM web form as visitors see it (/form/<tenant>/<token>, also inside an iframe on the
 * company's website): no sign-in, a hidden honeypot field, and the Turnstile check when the
 * form asks for it. Submitting creates a lead (or adds to the visitor's open lead).
 */
export default function PublicWebFormPage() {
  const { tenantSlug, token } = useParams();
  const base = `${API_BASE_URL}/public/crm/form/${encodeURIComponent(tenantSlug ?? '')}/${encodeURIComponent(token ?? '')}`;
  const q = useQuery({
    queryKey: ['public-web-form', tenantSlug, token],
    enabled: !!tenantSlug && !!token,
    retry: false,
    queryFn: async () => {
      const res = await fetch(base, { credentials: 'omit' });
      if (!res.ok) throw new Error('This form is not available.');
      return (await res.json()) as PublicForm;
    },
  });
  const [values, setValues] = useState<Record<string, string>>({});
  const [trap, setTrap] = useState('');
  const [captcha, setCaptcha] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const widget = useRef<HTMLDivElement>(null);
  const form = q.data;
  const needsCaptcha = !!form?.captcha && form.captcha !== 'none';

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => { meta.remove(); };
  }, []);

  useEffect(() => {
    if (!needsCaptcha || !TURNSTILE_SITE_KEY || !widget.current) return;
    const el = widget.current;
    const draw = () => window.turnstile?.render(el, { sitekey: TURNSTILE_SITE_KEY, callback: setCaptcha });
    if (window.turnstile) { draw(); return; }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    s.async = true;
    s.onload = draw;
    document.head.appendChild(s);
  }, [needsCaptcha]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, string> = { ...values, [form.honeypot_field ?? 'website_url']: trap };
      if (captcha) body.captcha_token = captcha;
      const res = await fetch(`${base}/submit`, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof out?.message === 'string' ? out.message : 'The form could not be sent; please try again.');
      if (out.redirect_url && /^https:\/\//.test(out.redirect_url)) { window.top!.location.href = out.redirect_url; return; }
      setDone(out.message ?? 'Thank you.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (q.isLoading) return <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!form) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 text-muted-foreground">
        <FileX2 className="h-8 w-8" /><p>This form is not available.</p>
      </div>
    );
  }
  if (done) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-3 p-8 text-center">
        <CheckCircle2 className="h-10 w-10 text-success-foreground" />
        <p className="text-base">{done}</p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-xl font-semibold">{form.name}</h1>
      {form.fields.map((f) => {
        const id = `wf-${f.name}`;
        const set = (v: string) => setValues((s) => ({ ...s, [f.name]: v }));
        return (
          <div key={f.name} className="space-y-1">
            <Label htmlFor={id}>{f.label}{f.required ? ' *' : ''}</Label>
            {f.type === 'textarea' ? (
              <Textarea id={id} required={f.required} maxLength={2000} value={values[f.name] ?? ''} onChange={(e) => set(e.target.value)} />
            ) : f.type === 'select' ? (
              <select id={id} required={f.required} className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={values[f.name] ?? ''} onChange={(e) => set(e.target.value)}>
                <option value="">—</option>
                {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <Input id={id} required={f.required} maxLength={255} type={f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : 'text'}
                value={values[f.name] ?? ''} onChange={(e) => set(e.target.value)} />
            )}
          </div>
        );
      })}
      {/* Honeypot: hidden from people, filled by bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="wf-trap">Leave this empty</label>
        <input id="wf-trap" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
      </div>
      {needsCaptcha && (TURNSTILE_SITE_KEY ? <div ref={widget} /> : null)}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy || (needsCaptcha && !!TURNSTILE_SITE_KEY && !captcha)} className="w-full">
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Send
      </Button>
    </form>
  );
}
