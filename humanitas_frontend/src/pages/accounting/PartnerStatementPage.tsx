import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { formatEtb } from '@/hooks/useAccounting';
import { STATEMENT_LINE_LABELS, statementDocLink, usePartnerStatement, type PartnerKind } from '@/hooks/useReceivables';
import { todayIso } from '@/lib/dualCalendar';
import { errorMessage } from '@/lib/errors';

const money = (v: number | null | undefined) => formatEtb(v ?? 0, false);
const AGE_HEAD: Array<[keyof import('@/hooks/useReceivables').AgedRow, string]> = [
  ['current', 'Not due'], ['d1_30', '1-30 days'], ['d31_60', '31-60 days'], ['d61_90', '61-90 days'], ['d90_plus', 'Over 90 days'],
];

/**
 * A customer's or vendor's statement of account (/accounting/statements/:partnerId): opening
 * balance, invoices (bills), credit notes and payments of the period with the running balance,
 * the closing balance, its ageing and the overdue invoices. Prints or saves as PDF; with
 * ?letter=<text> it prints as a reminder letter (payment follow-up).
 */
export default function PartnerStatementPage() {
  const { partnerId } = useParams();
  const [params, setParams] = useSearchParams();
  const kind: PartnerKind = params.get('kind') === 'payable' ? 'payable' : 'receivable';
  const to = params.get('to') || todayIso();
  const from = params.get('from') || `${to.slice(0, 4)}-01-01`;
  const letter = params.get('letter');
  const q = usePartnerStatement(partnerId, { kind, from, to });
  const s = q.data;
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
  const printed = useRef(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (s && params.get('auto') === '1' && !printed.current) {
      printed.current = true;
      setTimeout(() => window.print(), 300);
    }
    if (s) setReady(true);
  }, [s, params]);
  const owes = kind === 'payable' ? 'We owe' : 'Amount due';
  const incLabel = kind === 'payable' ? 'Billed' : 'Invoiced';
  const decLabel = kind === 'payable' ? 'Paid' : 'Paid / credited';

  return (
    <div className="min-h-full bg-muted/40 p-3 sm:p-6">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 print:hidden">
        <Button asChild variant="ghost" size="sm">
          <Link to={`/accounting/receivables?tab=${kind === 'payable' ? 'payable' : 'receivable'}`}><ArrowLeft className="mr-1 h-4 w-4" /> Back</Link>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <DateInput value={from} onChange={(e) => set('from', e.target.value)} className="w-auto min-w-[15rem] h-9 text-xs" aria-label="From" />
          <span className="text-xs text-muted-foreground">to</span>
          <DateInput value={to} onChange={(e) => set('to', e.target.value)} className="w-auto min-w-[15rem] h-9 text-xs" aria-label="To" />
          <Button size="sm" onClick={() => window.print()} disabled={!ready}>
            <Printer className="mr-1 h-4 w-4" /> Print or save as PDF
          </Button>
        </div>
      </div>
      {q.isLoading && <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
      {q.isError && <div className="p-6 text-sm text-destructive">{errorMessage(q.error)}</div>}
      {s && (
        <div className="print-document mx-auto max-w-[210mm] bg-card p-6 text-sm text-card-foreground shadow sm:p-[10mm] print:p-0 print:shadow-none">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
            <div>
              <div className="text-lg font-bold">{s.company?.name ?? ''}</div>
              {s.company?.tin && <div className="text-xs text-muted-foreground">TIN {s.company.tin}</div>}
              {(s.company?.phone || s.company?.email) && <div className="text-xs text-muted-foreground">{[s.company?.phone, s.company?.email].filter(Boolean).join(' · ')}</div>}
            </div>
            <div className="text-right">
              <div className="text-lg font-semibold">{letter ? 'Payment reminder' : 'Statement of account'}</div>
              <div className="text-xs text-muted-foreground">{s.from} – {s.to}</div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap justify-between gap-4">
            <div>
              <div className="text-xs uppercase text-muted-foreground">{kind === 'payable' ? 'Vendor' : 'Customer'}</div>
              <div className="font-semibold">{s.partner.legal_name || s.partner.name}</div>
              {s.partner.tin && <div className="text-xs">TIN {s.partner.tin}{s.partner.vat_number ? ` · VAT ${s.partner.vat_number}` : ''}</div>}
              <div className="text-xs text-muted-foreground">{[s.partner.street, s.partner.woreda, s.partner.subcity, s.partner.city].filter(Boolean).join(', ')}</div>
              <div className="text-xs text-muted-foreground">{[s.partner.phone || s.partner.mobile, s.partner.email].filter(Boolean).join(' · ')}</div>
            </div>
            <div className="rounded-md border px-4 py-2 text-right">
              <div className="text-xs text-muted-foreground">{owes} on {s.to}</div>
              <div className="text-xl font-bold tabular-nums">{money(s.closing)}</div>
            </div>
          </div>

          {letter && <p className="mt-6 whitespace-pre-line leading-relaxed">{letter}</p>}

          <table className="mt-6 w-full border-collapse text-xs" aria-label="Statement lines">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-1.5 pr-2 font-medium">Date</th>
                <th className="py-1.5 pr-2 font-medium">Document</th>
                <th className="py-1.5 pr-2 font-medium">Due</th>
                <th className="py-1.5 pr-2 text-right font-medium">{incLabel}</th>
                <th className="py-1.5 pr-2 text-right font-medium">{decLabel}</th>
                <th className="py-1.5 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b">
                <td className="py-1.5 pr-2">{s.from}</td>
                <td className="py-1.5 pr-2 font-medium" colSpan={4}>Opening balance</td>
                <td className="py-1.5 text-right tabular-nums">{money(s.opening)}</td>
              </tr>
              {s.lines.map((l, i) => (
                <tr key={`${l.doc_id}-${l.reference}-${i}`} className="border-b border-border/60">
                  <td className="py-1.5 pr-2 align-top">{l.date}</td>
                  <td className="py-1.5 pr-2 align-top">
                    <span className="text-muted-foreground">{STATEMENT_LINE_LABELS[l.type]} </span>
                    <Link to={statementDocLink(kind, l)} className="font-medium hover:underline print:no-underline">{l.reference}</Link>
                    {l.memo && <div className="text-[10px] text-muted-foreground">{l.memo}</div>}
                  </td>
                  <td className="py-1.5 pr-2 align-top">{l.due_date ?? ''}</td>
                  <td className="py-1.5 pr-2 text-right align-top tabular-nums">{l.increase ? money(l.increase) : ''}</td>
                  <td className="py-1.5 pr-2 text-right align-top tabular-nums">{l.decrease ? money(l.decrease) : ''}</td>
                  <td className="py-1.5 text-right align-top tabular-nums">{money(l.balance)}</td>
                </tr>
              ))}
              {s.lines.length === 0 && (
                <tr><td colSpan={6} className="py-4 text-center text-muted-foreground">No documents or payments in this period</td></tr>
              )}
              {/* A body row, not a table footer: browsers repeat footers on every printed page. */}
              <tr className="border-t font-semibold">
                <td className="py-1.5 pr-2" colSpan={3}>Closing balance on {s.to}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money(s.increases)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money(s.decreases)}</td>
                <td className="py-1.5 text-right tabular-nums">{money(s.closing)}</td>
              </tr>
            </tbody>
          </table>

          <table className="mt-6 w-full border-collapse text-xs" aria-label="Ageing">
            <thead>
              <tr className="border-b text-muted-foreground">
                {AGE_HEAD.map(([, label]) => <th key={label} className="py-1.5 text-right font-medium">{label}</th>)}
                {Number(s.ageing.credits) !== 0 && <th className="py-1.5 text-right font-medium">Credits</th>}
                <th className="py-1.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                {AGE_HEAD.map(([k]) => <td key={k} className="py-1.5 text-right tabular-nums">{money(s.ageing[k] as number)}</td>)}
                {Number(s.ageing.credits) !== 0 && <td className="py-1.5 text-right tabular-nums">{money(s.ageing.credits)}</td>}
                <td className="py-1.5 text-right font-semibold tabular-nums">{money(s.ageing.total)}</td>
              </tr>
            </tbody>
          </table>

          {s.overdue.length > 0 && (
            <div className="mt-6">
              <div className="mb-1 font-semibold">Overdue</div>
              <table className="w-full border-collapse text-xs" aria-label="Overdue documents">
                <tbody>
                  {s.overdue.map((d) => (
                    <tr key={d.id} className="border-b border-border/60">
                      <td className="py-1 pr-2">{d.name}</td>
                      <td className="py-1 pr-2 text-muted-foreground">due {d.due_date ?? d.date}</td>
                      <td className="py-1 pr-2 text-destructive">{d.days_overdue} days overdue</td>
                      <td className="py-1 text-right tabular-nums">{money(d.open)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-8 text-[10px] text-muted-foreground">
            Amounts after any tax withheld. Please let us know if your records differ.
          </p>
        </div>
      )}
    </div>
  );
}
