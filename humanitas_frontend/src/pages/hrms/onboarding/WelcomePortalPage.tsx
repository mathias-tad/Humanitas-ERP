import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getAuthHeaders } from '@/context/AuthContext';
import { CheckCircle, Circle, FileText, Shield, User, Video, PenLine, Loader2 } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || '';

const STEPS = [
  {
    key: 'personal_info_completed',
    label: 'Complete Personal Information',
    icon: User,
    description: 'Verify and complete your profile details, emergency contacts, and bank information.',
  },
  {
    key: 'documents_uploaded',
    label: 'Upload Required Documents',
    icon: FileText,
    description: 'Upload your ID, educational certificates, and any required compliance documents.',
  },
  {
    key: 'policy_accepted',
    label: 'Accept Company Policies',
    icon: Shield,
    description: 'Read and accept the employee handbook, code of conduct, and HR policies.',
  },
  {
    key: 'contract_signed',
    label: 'Sign Employment Contract',
    icon: PenLine,
    description: 'Review and sign your employment contract electronically.',
  },
  {
    key: 'orientation_viewed',
    label: 'Complete Orientation',
    icon: Video,
    description: 'Watch the company orientation and welcome materials.',
  },
];

export default function WelcomePortalPage() {
  const queryClient = useQueryClient();
  const [signingStep, setSigningStep] = useState<string | null>(null);
  const [signature, setSignature] = useState('');

  const { data: status, isLoading } = useQuery({
    queryKey: ['welcome-portal'],
    queryFn: async () => {
      const res = await fetch(`${API}/hrms/onboarding/welcome-portal`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to load welcome portal status');
      return res.json();
    },
  });

  const mutation = useMutation({
    mutationFn: async (vars: { step: string; value: boolean; e_signature?: string }) => {
      const res = await fetch(`${API}/hrms/onboarding/welcome-portal/step`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(vars),
      });
      if (!res.ok) throw new Error('Failed to update step');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['welcome-portal'] });
      setSigningStep(null);
      setSignature('');
    },
  });

  const completed = STEPS.filter((s) => status?.[s.key]).length;
  const pct = Math.round((completed / STEPS.length) * 100);
  const allDone = completed === STEPS.length;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-primary animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="max-w-2xl w-full">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-primary rounded-2xl flex items-center justify-center mx-auto mb-4">
            <span className="text-3xl">👋</span>
          </div>
          <h1 className="text-3xl font-bold text-foreground">Welcome to the Team!</h1>
          <p className="text-muted-foreground mt-2">Complete these steps to get fully set up</p>
        </div>

        {/* Progress bar */}
        <div className="bg-card rounded-2xl border border-border p-6 mb-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-muted-foreground text-sm">{completed}/{STEPS.length} steps completed</span>
            <span className="text-primary font-bold">{pct}%</span>
          </div>
          <div className="h-2 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {allDone && (
          <div className="bg-success-surface border border-success/30 rounded-xl p-4 mb-4 text-center">
            <CheckCircle className="w-8 h-8 text-success-foreground mx-auto mb-2" />
            <p className="text-success-foreground font-semibold">
              All steps completed! You are fully onboarded. 🎉
            </p>
          </div>
        )}

        {/* Steps */}
        <div className="space-y-3">
          {STEPS.map((step) => {
            const done = !!status?.[step.key];
            const isSigning = signingStep === step.key;

            return (
              <div
                key={step.key}
                className={`bg-card border rounded-xl p-5 transition-all ${
                  done ? 'border-success/40' : 'border-border hover:border-border/80'
                }`}
              >
                <div className="flex items-start gap-4">
                  <div className={`mt-0.5 flex-shrink-0 ${done ? 'text-success-foreground' : 'text-muted-foreground'}`}>
                    {done ? <CheckCircle className="w-6 h-6" /> : <Circle className="w-6 h-6" />}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <step.icon className="w-4 h-4 text-primary" />
                      <h3 className={`font-semibold ${done ? 'text-success-foreground line-through' : 'text-foreground'}`}>
                        {step.label}
                      </h3>
                    </div>
                    <p className="text-muted-foreground text-sm mt-1">{step.description}</p>

                    {/* E-signature capture for contract */}
                    {step.key === 'contract_signed' && !done && (
                      <div className="mt-3">
                        {isSigning ? (
                          <div className="space-y-2">
                            <input
                              className="w-full border border-border bg-muted rounded-lg px-3 py-2 text-foreground placeholder-muted-foreground text-sm"
                              placeholder="Type your full legal name as digital signature"
                              value={signature}
                              onChange={(e) => setSignature(e.target.value)}
                            />
                            <div className="flex gap-2">
                              <button
                                onClick={() =>
                                  mutation.mutate({ step: step.key, value: true, e_signature: signature })
                                }
                                disabled={!signature.trim() || mutation.isPending}
                                className="flex-1 bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground rounded-lg px-4 py-2 text-sm font-semibold"
                              >
                                {mutation.isPending ? (
                                  <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                                ) : (
                                  'Sign & Complete'
                                )}
                              </button>
                              <button
                                onClick={() => setSigningStep(null)}
                                className="px-4 py-2 text-sm text-muted-foreground"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            onClick={() => setSigningStep(step.key)}
                            className="mt-2 text-sm bg-primary/20 text-primary px-4 py-2 rounded-lg hover:bg-primary/30"
                          >
                            Sign Contract
                          </button>
                        )}
                      </div>
                    )}

                    {!done && step.key !== 'contract_signed' && (
                      <button
                        onClick={() => mutation.mutate({ step: step.key, value: true })}
                        disabled={mutation.isPending}
                        className="mt-3 text-sm bg-muted hover:bg-accent text-foreground px-4 py-2 rounded-lg"
                      >
                        {mutation.isPending ? (
                          <Loader2 className="w-3 h-3 animate-spin inline" />
                        ) : (
                          'Mark as Complete'
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
