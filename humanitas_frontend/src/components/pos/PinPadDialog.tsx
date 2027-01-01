import { useCallback, useEffect, useRef, useState } from 'react';
import { Delete, LogIn } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface PinPadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The PIN, and the chosen cashier when a cashier list is given. */
  onSubmit: (pin: string, userId?: string) => void;
  loading?: boolean;
  error?: string | null;
  title?: string;
  description?: string;
  /** Switching: pick who takes over before typing their PIN. */
  cashiers?: { id: string; full_name: string }[];
  submitLabel?: string;
}

const PIN_LENGTH = 6;
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

export function PinPadDialog({ open, onOpenChange, onSubmit, loading, error, title, description, cashiers, submitLabel }: PinPadDialogProps) {
  const [pin, setPin] = useState('');
  const [userId, setUserId] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const needsUser = !!cashiers;

  useEffect(() => {
    if (open) { setPin(''); setUserId(''); }
  }, [open]);

  const appendDigit = useCallback((d: string) => {
    setPin(prev => prev.length < PIN_LENGTH ? prev + d : prev);
  }, []);

  const deleteLast = useCallback(() => {
    setPin(prev => prev.slice(0, -1));
  }, []);

  const ready = pin.length >= 4 && (!needsUser || !!userId);
  const handleSubmit = useCallback(() => {
    if (ready) onSubmit(pin, needsUser ? userId : undefined);
  }, [ready, pin, userId, needsUser, onSubmit]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') appendDigit(e.key);
      else if (e.key === 'Backspace') deleteLast();
      else if (e.key === 'Enter' && ready) handleSubmit();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, appendDigit, deleteLast, handleSubmit, ready]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[360px] p-6" ref={containerRef}>
        <DialogHeader>
          <DialogTitle className="text-center">{title || 'Enter PIN'}</DialogTitle>
          {description && <DialogDescription className="text-center">{description}</DialogDescription>}
        </DialogHeader>

        {needsUser && (
          <div className="space-y-1.5">
            <Label htmlFor="pin-cashier">Cashier</Label>
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger id="pin-cashier"><SelectValue placeholder={cashiers!.length ? 'Who is taking over?' : 'No cashier has a PIN yet'} /></SelectTrigger>
              <SelectContent>
                {cashiers!.map((c) => <SelectItem key={c.id} value={c.id}>{c.full_name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="flex justify-center gap-2 my-4">
          {Array.from({ length: PIN_LENGTH }).map((_, i) => (
            <div
              key={i}
              className={cn(
                'w-4 h-4 rounded-full border-2 transition-colors',
                i < pin.length ? 'bg-primary border-primary' : 'border-muted-foreground/40',
              )}
            />
          ))}
        </div>

        {error && (
          <p className="text-center text-sm text-destructive mb-2">{error}</p>
        )}

        <div className="grid grid-cols-3 gap-2">
          {DIGITS.map((d, i) => {
            if (d === '') return <div key={i} />;
            if (d === 'del') {
              return (
                <Button
                  key={i}
                  variant="outline"
                  size="lg"
                  className="h-14 text-lg"
                  onClick={deleteLast}
                  disabled={loading}
                  aria-label="Delete last digit"
                >
                  <Delete className="h-5 w-5" />
                </Button>
              );
            }
            return (
              <Button
                key={i}
                variant="outline"
                size="lg"
                className="h-14 text-xl font-semibold"
                onClick={() => appendDigit(d)}
                disabled={loading}
              >
                {d}
              </Button>
            );
          })}
        </div>

        <Button
          className="mt-4 w-full h-12 text-base"
          onClick={handleSubmit}
          disabled={!ready || loading}
        >
          <LogIn className="mr-2 h-5 w-5" />
          {loading ? 'Please wait…' : (submitLabel ?? 'Switch User')}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
