import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getAuthHeaders } from '@/context/AuthContext';
import { Bot, Zap, FileText, Globe, Palette, Save, ToggleLeft, ToggleRight, BookOpen, Sliders } from 'lucide-react';
import { toast } from 'sonner';
import { CompanyKnowledgeVaultTab } from '@/components/ai/CompanyKnowledgeVaultTab';

const API = import.meta.env.VITE_API_URL || '';

const TIERS = [
  { key: 'ai.help', label: 'AI Chat Help', description: 'Conversational assistant — answers questions, guides navigation', icon: Bot },
  { key: 'ai.actions', label: 'AI Actions', description: 'Execute system actions on behalf of users (create records, approve requests)', icon: Zap },
  { key: 'ai.documents', label: 'AI Document Engine', description: 'Generate professional PDF/DOCX documents from database data', icon: FileText },
];

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'am', label: 'Amharic (አማርኛ)' },
  { value: 'ar', label: 'Arabic (العربية)' },
  { value: 'fr', label: 'French (Français)' },
  { value: 'es', label: 'Spanish (Español)' },
];

const FONTS = ['Inter', 'Roboto', 'Georgia', 'Times New Roman', 'Arial'];

export default function AiSettingsPage() {
  const qc = useQueryClient();
  const { data: config, isLoading } = useQuery({
    queryKey: ['ai-settings'],
    queryFn: async () => {
      const res = await fetch(`${API}/ai/settings`, { credentials: 'include', headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
  });

  const [tiers, setTiers] = useState<string[]>([]);
  const [maxRecords, setMaxRecords] = useState(50);
  const [language, setLanguage] = useState('en');
  const [brandingColor, setBrandingColor] = useState('#D4AF37');
  const [brandingFont, setBrandingFont] = useState('Inter');
  const [initialized, setInitialized] = useState(false);
  const [activeTab, setActiveTab] = useState<'capabilities' | 'vault'>('capabilities');

  React.useEffect(() => {
    if (config && !initialized) {
      setTiers(config.ai_capability_tiers_enabled || []);
      setMaxRecords(config.max_action_records_per_bulk || 50);
      setLanguage(config.response_language || 'en');
      setBrandingColor(config.doc_branding_primary_color || '#D4AF37');
      setBrandingFont(config.doc_branding_font || 'Inter');
      setInitialized(true);
    }
  }, [config, initialized]);

  const mutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await fetch(`${API}/ai/settings`, {
        method: 'PUT', credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
    onSuccess: () => { toast.success('AI settings saved'); qc.invalidateQueries({ queryKey: ['ai-settings'] }); },
    onError: () => toast.error('Failed to save settings'),
  });

  const toggleTier = (key: string) => {
    setTiers(prev => prev.includes(key) ? prev.filter(t => t !== key) : [...prev, key]);
  };

  const handleSave = () => {
    mutation.mutate({
      ai_capability_tiers_enabled: tiers,
      max_action_records_per_bulk: maxRecords,
      response_language: language,
      doc_branding_primary_color: brandingColor,
      doc_branding_font: brandingFont,
    });
  };

  if (isLoading) return <div className="p-8 text-muted-foreground">Loading AI settings...</div>;

  return (
    <div className={`p-6 space-y-6 ${activeTab === 'vault' ? 'max-w-6xl' : 'max-w-3xl'} transition-all duration-200`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border">
        <div>
          <h1 className="text-2xl font-bold text-foreground">AI Intelligence Suite</h1>
          <p className="text-muted-foreground dark:text-muted-foreground text-sm mt-1">Configure AI capability tiers, document branding, and tenant policy knowledge vault</p>
        </div>
        {activeTab === 'capabilities' && (
          <button onClick={handleSave} disabled={mutation.isPending}
            className="flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground px-5 py-2.5 rounded-xl font-semibold shadow-sm transition-all disabled:opacity-50">
            <Save className="w-4 h-4" />{mutation.isPending ? 'Saving...' : 'Save Settings'}
          </button>
        )}
      </div>

      {/* Top Tabs */}
      <div className="flex border-b border-border">
        <button
          onClick={() => setActiveTab('capabilities')}
          className={`flex items-center gap-2 px-5 py-3 border-b-2 font-medium text-sm transition-all ${
            activeTab === 'capabilities'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground'
          }`}
        >
          <Sliders className="w-4 h-4" />
          Capability Tiers & Branding
        </button>
        <button
          onClick={() => setActiveTab('vault')}
          className={`flex items-center gap-2 px-5 py-3 border-b-2 font-medium text-sm transition-all ${
            activeTab === 'vault'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          Company Knowledge & Policy Vault
        </button>
      </div>

      {activeTab === 'vault' ? (
        <CompanyKnowledgeVaultTab />
      ) : (
        <>
          {/* Capability Tiers */}
          <div className="bg-card rounded-xl border border-border dark:border-border/60 p-5">
            <h2 className="font-semibold text-foreground dark:text-muted-foreground/60 mb-1">Capability Tiers</h2>
            <p className="text-xs text-muted-foreground dark:text-muted-foreground mb-4">Enable or disable specific AI features for this organization</p>
            <div className="space-y-3">
              {TIERS.map(tier => {
                const enabled = tiers.includes(tier.key);
                return (
                  <div key={tier.key} className={`flex items-center justify-between p-4 rounded-xl border-2 cursor-pointer transition-all ${ enabled ? 'border-primary bg-primary/5 dark:bg-primary/10' : 'border-border hover:border-muted-foreground/30' }`}
                    onClick={() => toggleTier(tier.key)}>
                    <div className="flex items-center gap-3">
                      <tier.icon className={`w-5 h-5 ${ enabled ? 'text-primary' : 'text-muted-foreground' }`} />
                      <div>
                        <p className="font-medium text-sm text-foreground">{tier.label}</p>
                        <p className="text-xs text-muted-foreground dark:text-muted-foreground">{tier.description}</p>
                      </div>
                    </div>
                    {enabled
                      ? <ToggleRight className="w-7 h-7 text-warning-foreground flex-shrink-0" />
                      : <ToggleLeft className="w-7 h-7 text-muted-foreground flex-shrink-0" />}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Action Limits */}
          <div className="bg-card rounded-xl border border-border dark:border-border/60 p-5">
            <h2 className="font-semibold text-foreground dark:text-muted-foreground/60 mb-1">Action Execution Limits</h2>
            <p className="text-xs text-muted-foreground dark:text-muted-foreground mb-4">Maximum records the AI can modify in a single bulk action</p>
            <div className="flex items-center gap-4">
              <input type="range" min={1} max={500} value={maxRecords} onChange={e => setMaxRecords(Number(e.target.value))}
                className="flex-1 accent-amber-500" />
              <span className="w-16 text-center font-bold text-foreground dark:text-muted-foreground/60 bg-muted py-1 rounded-lg">{maxRecords}</span>
            </div>
          </div>

          {/* Language */}
          <div className="bg-card rounded-xl border border-border dark:border-border/60 p-5">
            <h2 className="font-semibold text-foreground dark:text-muted-foreground/60 mb-1 flex items-center gap-2"><Globe className="w-4 h-4" /> Response Language</h2>
            <p className="text-xs text-muted-foreground dark:text-muted-foreground mb-4">Preferred language for AI responses</p>
            <select value={language} onChange={e => setLanguage(e.target.value)}
              className="border border-border dark:border-border bg-card rounded-lg px-3 py-2 text-sm w-full max-w-xs text-foreground">
              {LANGUAGES.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </div>

          {/* Document Branding */}
          <div className="bg-card rounded-xl border border-border dark:border-border/60 p-5">
            <h2 className="font-semibold text-foreground dark:text-muted-foreground/60 mb-1 flex items-center gap-2"><Palette className="w-4 h-4" /> Document Branding</h2>
            <p className="text-xs text-muted-foreground dark:text-muted-foreground mb-4">Branding applied to AI-generated PDF and DOCX documents</p>
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground dark:text-muted-foreground mb-1 block">Primary Color</label>
                <div className="flex items-center gap-3">
                  <input type="color" value={brandingColor} onChange={e => setBrandingColor(e.target.value)}
                    className="h-10 w-16 border rounded cursor-pointer" />
                  <span className="text-sm font-mono text-muted-foreground dark:text-muted-foreground">{brandingColor}</span>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground dark:text-muted-foreground mb-1 block">Font Family</label>
                <select value={brandingFont} onChange={e => setBrandingFont(e.target.value)}
                  className="border border-border dark:border-border bg-card rounded-lg px-3 py-2 text-sm w-full text-foreground">
                  {FONTS.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                </select>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
