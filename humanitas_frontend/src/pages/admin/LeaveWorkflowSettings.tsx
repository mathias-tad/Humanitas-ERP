import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Plus, Trash2, Settings, Save, ArrowUp, ArrowDown } from "lucide-react";
import { API_BASE_URL } from "@/config/api.config";

interface WorkflowStep {
    id?: string;
    step_order: number;
    role_required: string;
    is_final: boolean;
}

export default function LeaveWorkflowSettings() {
    const [steps, setSteps] = useState<WorkflowStep[]>([]);
    const [availableRoles, setAvailableRoles] = useState<string[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        fetchWorkflow();
        fetchRoles();
    }, []);

    const fetchRoles = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/leave/roles`, {
                credentials: 'include'
            });
            if (res.ok) {
                const data = await res.json();
                setAvailableRoles(data.map((r: any) => r.name));
            }
        } catch (e) {
            console.error(e);
            toast.error("Failed to load roles");
        }
    };

    const fetchWorkflow = async () => {
        setLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/leave/workflow`, {
                credentials: 'include'
            });
            if (res.ok) {
                const data = await res.json();
                if (data.length === 0) {
                    // Default to empty workflow
                    setSteps([]);
                } else {
                    setSteps(data);
                }
            }
        } catch (e) {
            console.error(e);
            toast.error("Failed to load workflow");
        } finally {
            setLoading(false);
        }
    };

    const addStep = () => {
        const defaultRole = availableRoles.length > 0 ? availableRoles[0] : 'Manager';
        const newStep: WorkflowStep = {
            step_order: steps.length + 1,
            role_required: defaultRole,
            is_final: steps.length === 0 // First step is final by default
        };
        setSteps([...steps, newStep]);
    };



    const removeStep = (index: number) => {
        const newSteps = steps.filter((_, i) => i !== index);
        // Reorder
        setSteps(newSteps.map((s, i) => ({ ...s, step_order: i + 1 })));
    };

    const moveStep = (index: number, direction: 'up' | 'down') => {
        if (direction === 'up' && index === 0) return;
        if (direction === 'down' && index === steps.length - 1) return;

        const newSteps = [...steps];
        const swapIndex = direction === 'up' ? index - 1 : index + 1;
        [newSteps[index], newSteps[swapIndex]] = [newSteps[swapIndex], newSteps[index]];

        // Reorder
        setSteps(newSteps.map((s, i) => ({ ...s, step_order: i + 1 })));
    };

    const updateStep = (index: number, field: keyof WorkflowStep, value: any) => {
        const newSteps = [...steps];
        newSteps[index] = { ...newSteps[index], [field]: value };
        setSteps(newSteps);
    };

    const handleSave = async () => {
        if (steps.length === 0) {
            toast.error("Add at least one approval step");
            return;
        }

        // Ensure last step is marked as final
        const finalSteps = steps.map((s, i) => ({
            ...s,
            is_final: i === steps.length - 1
        }));

        setLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/leave/workflow`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(finalSteps),
            });

            if (res.ok) {
                toast.success('Workflow saved successfully');
                fetchWorkflow();
            } else {
                const error = await res.json();
                toast.error(error.message || 'Failed to save workflow');
            }
        } catch (error) {
            console.error(error);
            toast.error('Failed to save workflow');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async () => {
        if (!confirm("Delete the approval workflow? Leave will revert to single-step approval.")) return;

        setLoading(true);
        try {
            // Sending empty array to clear workflow using the POST endpoint (since we used setWorkflowSteps with empty array support in backend? actually setWorkflowSteps takes array, so empty array works)
            // Wait, my backend logic for setWorkflowSteps does DELETE FROM leave_workflows first. 
            // So posting [] should clear it.
            const res = await fetch(`${API_BASE_URL}/leave/workflow`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify([]),
            });

            if (res.ok) {
                toast.success('Workflow deleted. Single-step approval enabled.');
                setSteps([]);
            } else {
                const error = await res.json();
                toast.error(error.message || 'Failed to delete workflow');
            }
        } catch (error) {
            console.error(error);
            toast.error('Failed to delete workflow');
        } finally {
            setLoading(false);
        }
    };


    return (
        <div className="container mx-auto py-6 space-y-6">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Leave Approval Workflow</h1>
                    <p className="text-muted-foreground mt-2">
                        Configure multi-step approval hierarchy for leave requests.
                    </p>
                </div>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <Settings className="h-5 w-5" />
                        Approval Steps Configuration
                    </CardTitle>
                    <CardDescription>
                        Define the approval steps required for leave requests. Steps are processed in order.
                        If no workflow is configured, all leave requests require single-step approval (Manager/Admin).
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                    <div className="space-y-4">
                        {steps.map((step, index) => (
                            <div key={index} className="flex items-center gap-4 p-4 border rounded-lg bg-surface-1">
                                <div className="flex flex-col gap-1">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => moveStep(index, 'up')}
                                        disabled={index === 0}
                                        className="h-6 w-6 p-0"
                                    >
                                        <ArrowUp className="h-3 w-3" />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => moveStep(index, 'down')}
                                        disabled={index === steps.length - 1}
                                        className="h-6 w-6 p-0"
                                    >
                                        <ArrowDown className="h-3 w-3" />
                                    </Button>
                                </div>

                                <div className="flex items-center justify-center w-12 h-12 rounded-full bg-primary/10 text-primary font-bold">
                                    {index + 1}
                                </div>

                                <div className="flex-1 grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label>Role Required</Label>
                                        <select
                                            className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
                                            value={step.role_required}
                                            onChange={(e) => updateStep(index, 'role_required', e.target.value)}
                                        >
                                            {availableRoles.map(role => (
                                                <option key={role} value={role}>{role}</option>
                                            ))}
                                            {availableRoles.length === 0 && (
                                                <option value="" disabled>Loading roles...</option>
                                            )}
                                        </select>
                                    </div>

                                    <div className="flex items-end">
                                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                            {index === steps.length - 1 && (
                                                <span className="px-2 py-1 bg-success-surface text-success-foreground rounded-full text-xs font-medium">
                                                    Final Step
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => removeStep(index)}
                                    className="text-destructive hover:text-destructive hover:bg-destructive-surface"
                                >
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </div>
                        ))}

                        {steps.length === 0 && (
                            <div className="text-center py-12 border-2 border-dashed rounded-lg">
                                <Settings className="h-10 w-10 mx-auto mb-3 opacity-20" />
                                <p className="text-muted-foreground">No approval workflow configured.</p>
                                <p className="text-sm text-muted-foreground mt-1">
                                    Leave requests will require single-step approval.
                                </p>
                            </div>
                        )}
                    </div>

                    <div className="flex gap-2">
                        <Button onClick={addStep} variant="outline">
                            <Plus className="h-4 w-4 mr-2" /> Add Step
                        </Button>
                        {steps.length > 0 && (
                            <>
                                <Button onClick={handleSave} disabled={loading} className="bg-primary hover:bg-primary">
                                    <Save className="h-4 w-4 mr-2" /> Save Workflow
                                </Button>
                                <Button onClick={handleDelete} disabled={loading} variant="destructive">
                                    <Trash2 className="h-4 w-4 mr-2" /> Delete Workflow
                                </Button>
                            </>
                        )}
                    </div>

                    <div className="bg-primary/10 border border-primary/20 rounded-md p-4 text-sm">
                        <p className="font-medium text-primary mb-2">📋 How it works:</p>
                        <ul className="list-disc list-inside space-y-1 text-primary">
                            <li>Steps are processed in the order shown above</li>
                            <li>Each step requires approval from a user with the specified role</li>
                            <li>Once the final step approves, the leave is fully approved</li>
                            <li>Any step can reject the request, ending the workflow</li>
                        </ul>
                    </div>
                </CardContent>
            </Card>
        </div >
    );
}
