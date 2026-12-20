
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription
} from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2, XCircle, AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner"; // Assuming sonner is used, or useToast

export function AbsencePenalties() {
    const { hasPermission } = useAuth();
    const queryClient = useQueryClient();
    const [rejectId, setRejectId] = useState<string | null>(null);
    const [rejectReason, setRejectReason] = useState("");
    const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);

    // Fetch Pending Penalties
    const { data: penalties = [], isLoading } = useQuery({
        queryKey: ["absence-penalties", "pending"],
        queryFn: async () => {
            // Auth is the HttpOnly cookie (credentials: 'include' + refresh-on-401 inside api)
            return api.get<any[]>("/absence-penalty/pending");
        },
        enabled: !!hasPermission("absence_penalty_approve"),
    });

    // Approve Mutation
    const approveMutation = useMutation({
        mutationFn: async (id: string) => {
            return api.post(`/absence-penalty/${id}/approve`);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["absence-penalties"] });
            toast.success("Penalty approved successfully");
        },
        onError: (error) => {
            toast.error(`Error: ${error.message}`);
        }
    });

    // Reject Mutation
    const rejectMutation = useMutation({
        mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
            return api.post(`/absence-penalty/${id}/reject`, { reason });
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["absence-penalties"] });
            setIsRejectModalOpen(false);
            setRejectId(null);
            setRejectReason("");
            toast.success("Penalty rejected");
        },
        onError: (error) => {
            toast.error(`Error: ${error.message}`);
        }
    });

    const handleApprove = (id: string) => {
        if (confirm("Are you sure you want to approve this penalty? It will be deducted from payroll.")) {
            approveMutation.mutate(id);
        }
    };

    const handleRejectClick = (id: string) => {
        setRejectId(id);
        setIsRejectModalOpen(true);
    };

    const submitReject = () => {
        if (!rejectId || !rejectReason) return;
        rejectMutation.mutate({ id: rejectId, reason: rejectReason });
    };

    if (isLoading) {
        return <div className="flex justify-center p-8"><Loader2 className="animate-spin" /></div>;
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle>Absence Penalty Approvals</CardTitle>
                <CardDescription>Review and approve automatic absence penalties before they are applied to payroll.</CardDescription>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader className="erp-table-header">
                        <TableRow>
                            <TableHead>Employee</TableHead>
                            <TableHead>Date Created</TableHead>
                            <TableHead>Amount</TableHead>
                            <TableHead>Reason</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {penalties.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                                    No pending penalties found.
                                </TableCell>
                            </TableRow>
                        ) : (
                            penalties.map((p: any) => (
                                <TableRow key={p.id} className="erp-table-row">
                                    <TableCell>
                                        <div>
                                            <p className="font-medium">{p.full_name}</p>
                                            <p className="text-xs text-muted-foreground">{p.department} - {p.position}</p>
                                        </div>
                                    </TableCell>
                                    <TableCell>{new Date(p.created_at).toLocaleDateString()}</TableCell>
                                    <TableCell className="font-semibold text-destructive">
                                        {parseFloat(p.amount).toLocaleString()} ETB
                                    </TableCell>
                                    <TableCell className="max-w-[200px] truncate" title={p.reason}>{p.reason}</TableCell>
                                    <TableCell>
                                        <Badge variant="outline" className="bg-warning-surface text-warning-foreground border-warning/30">
                                            {p.status}
                                        </Badge>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex gap-2">
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                className="text-success-foreground hover:text-success-foreground hover:bg-success-surface"
                                                onClick={() => handleApprove(p.id)}
                                                disabled={approveMutation.isPending}
                                            >
                                                <CheckCircle2 className="w-4 h-4 mr-1" /> Approve
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                className="text-destructive hover:text-destructive hover:bg-destructive-surface"
                                                onClick={() => handleRejectClick(p.id)}
                                            >
                                                <XCircle className="w-4 h-4 mr-1" /> Reject
                                            </Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </CardContent>

            <Dialog open={isRejectModalOpen} onOpenChange={setIsRejectModalOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Reject Penalty</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <AlertTriangle className="w-8 h-8 text-warning-foreground mx-auto" />
                        <p className="text-center text-sm text-muted-foreground">
                            You are about to reject this penalty. The amount will <strong>NOT</strong> be deducted from payroll.
                            Please provide a reason.
                        </p>
                        <Textarea
                            placeholder="Reason for rejection..."
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                        />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsRejectModalOpen(false)}>Cancel</Button>
                        <Button variant="destructive" onClick={submitReject} disabled={rejectMutation.isPending}>
                            Confirm Rejection
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
