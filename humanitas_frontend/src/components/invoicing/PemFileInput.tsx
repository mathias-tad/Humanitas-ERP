import { useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export type PemKind = 'certificate' | 'private-key';

const RULES: Record<PemKind, { accept: string; label: string }> = {
  certificate: { accept: '.pem,.crt,.cer,.txt', label: 'Upload certificate file' },
  'private-key': { accept: '.key,.pem,.txt', label: 'Upload private key file' },
};

/** A file's text (FileReader where Blob.text is missing). */
export function readText(f: File): Promise<string> {
  if (typeof f.text === 'function') return f.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ''));
    r.onerror = () => reject(r.error ?? new Error('The file could not be read'));
    r.readAsText(f);
  });
}

/** What is wrong with a file's text for this field, or null. */
export function pemFileProblem(kind: PemKind, text: string): string | null {
  if (kind === 'certificate') {
    if (/PRIVATE KEY-----/.test(text)) return 'This file contains a private key. Choose the certificate file (.pem or .crt) INSA sent.';
    if (!/-----BEGIN CERTIFICATE-----/.test(text)) return 'No certificate found in this file (-----BEGIN CERTIFICATE-----).';
    return null;
  }
  if (/-----BEGIN CERTIFICATE REQUEST-----/.test(text) && !/PRIVATE KEY-----/.test(text)) return 'This is the request (CSR), not the private key.';
  if (!/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) return 'No private key found in this file (-----BEGIN PRIVATE KEY-----).';
  return null;
}

/**
 * Reads a .pem/.crt/.key file in the browser and hands its text to the field, so nobody has to
 * copy and paste it. Nothing is uploaded until the form is saved; files over 64 KB are refused.
 */
export function PemFileInput({ kind, onText, disabled }: { kind: PemKind; onText: (text: string, fileName: string) => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);
  const rule = RULES[kind];
  return (
    <div className="flex items-center gap-2">
      <input
        ref={ref} type="file" accept={rule.accept} className="hidden" aria-label={rule.label} data-testid={`pem-file-${kind}`}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          if (f.size > 64 * 1024) { toast.error('That file is too large to be a certificate or key.'); return; }
          const text = (await readText(f)).replace(/\r\n/g, '\n').trim();
          const problem = pemFileProblem(kind, text);
          if (problem) { toast.error(problem); return; }
          setName(f.name);
          onText(`${text}\n`, f.name);
        }}
      />
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => ref.current?.click()}>
        <FileUp className="mr-1 h-4 w-4" /> {rule.label}
      </Button>
      {name && <span className="truncate text-xs text-muted-foreground">{name}</span>}
    </div>
  );
}
