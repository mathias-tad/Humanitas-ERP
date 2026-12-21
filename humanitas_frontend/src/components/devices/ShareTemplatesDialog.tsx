import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { API_BASE_URL } from "@/config/api.config";
import { getAuthHeaders } from "@/context/AuthContext";

interface Terminal {
  id: string;
  name: string;
  serial_number?: string;
  location?: string | null;
  branch_id?: string | null;
  is_authorized?: boolean;
  status?: string;
}

async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "include",
    headers: { ...(getAuthHeaders() as Record<string, string>), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `Request failed (${res.status})`);
  return (data?.data ?? data) as T;
}

/**
 * Sends an employee's fingerprints, faces and palms to the terminals an administrator picks, also
 * outside the employee's branch (new enrollments go to the branch's terminals by themselves). The
 * employee is put on a terminal first when missing; the Terminals list shows what each one took.
 */
export function ShareTemplatesDialog({
  open, onClose, userId, employeeName, employeeBranchId, onDone,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  employeeName: string;
  employeeBranchId?: string | null;
  onDone?: () => void;
}) {
  const terminals = useQuery<Terminal[]>({
    queryKey: ["biometric-devices"],
    queryFn: () => call<Terminal[]>(`${API_BASE_URL}/biometric-devices`),
    enabled: open,
  });
  const authorized = useMemo(() => (terminals.data ?? []).filter((t) => t.is_authorized !== false), [terminals.data]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  // The employee's own branch is ticked to start with (that is where new enrollments go anyway).
  useEffect(() => {
    if (open) setChosen(new Set(authorized.filter((t) => !t.branch_id || !employeeBranchId || t.branch_id === employeeBranchId).map((t) => t.id)));
  }, [open, authorized, employeeBranchId]);

  const send = useMutation({
    mutationFn: () => call<{ message: string }>(`${API_BASE_URL}/biometric-devices/users/${userId}/templates/share`, "POST", { deviceIds: [...chosen] }),
    onSuccess: (r) => {
      toast.success(r.message);
      onDone?.();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (id: string) => setChosen((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send fingerprints and face</DialogTitle>
          <DialogDescription>
            {employeeName}'s fingerprints, face and palm go to the terminals you tick, so they can punch there without enrolling again.
            A face or palm only works on terminals of the same kind as the one it was enrolled on.
          </DialogDescription>
        </DialogHeader>
        {terminals.isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : authorized.length === 0 ? (
          <p className="text-sm text-muted-foreground">No authorized terminal yet.</p>
        ) : (
          <div className="max-h-72 overflow-auto divide-y rounded-md border">
            {authorized.map((t) => (
              <label key={t.id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-muted/50">
                <Checkbox checked={chosen.has(t.id)} onCheckedChange={() => toggle(t.id)} aria-label={t.name} />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{t.name}</span>
                  <span className="block text-xs text-muted-foreground font-mono">
                    {t.serial_number}{t.location ? ` · ${t.location}` : ""}
                    {employeeBranchId && t.branch_id && t.branch_id !== employeeBranchId ? " · other branch" : ""}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => send.mutate()} disabled={send.isPending || chosen.size === 0}>
            {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send to {chosen.size} terminal{chosen.size === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
