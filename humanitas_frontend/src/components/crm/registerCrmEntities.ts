import { api } from '@/lib/api';
import { registerEntity } from '@/components/platform/entityRegistry';
import { formatMoney, leadWho, searchDeals, searchLeads, COMPLAINT_STATUS_LABEL, type Complaint, type Deal, type Lead } from '@/hooks/useCrm';
import { LeadForm } from './LeadForm';
import { OpportunityForm } from './OpportunityForm';

/** CRM records open in the side drawer from anywhere, and Ctrl+K finds them (featureslist §29). */
registerEntity<Lead>({
  type: 'crm_lead',
  label: 'lead',
  module: 'crm',
  permissions: { view: 'view_crm_leads', create: 'create_crm_leads' },
  search: searchLeads,
  toOption: (l) => ({ id: l.id, label: l.title, description: [l.code, leadWho(l)].join(' · ') }),
  quickCreate: (title) => api.post<Lead>('/crm/leads', { title, person_name: title }),
  Form: LeadForm,
});

registerEntity<Deal>({
  type: 'crm_opportunity',
  label: 'deal',
  module: 'crm',
  permissions: { view: 'view_crm_opportunities', create: 'create_crm_opportunities' },
  search: searchDeals,
  toOption: (d) => ({ id: d.id, label: d.name, description: [d.code, d.contact_name, `${formatMoney(d.expected_revenue)} · ${d.stage_name}`].filter(Boolean).join(' · ') }),
  quickCreate: (name) => api.post<Deal>('/crm/opportunities', { name }),
  Form: OpportunityForm,
});

registerEntity<Complaint>({
  type: 'crm_complaint',
  label: 'complaint',
  module: 'crm',
  permissions: { view: 'view_crm_complaints', create: 'create_crm_complaints' },
  search: (q) => api.get<{ data: Complaint[] }>(`/crm/complaints?q=${encodeURIComponent(q)}&limit=20`).then((r) => r.data),
  toOption: (c) => ({ id: c.id, label: c.subject, description: [c.code, COMPLAINT_STATUS_LABEL[c.status] ?? c.status].join(' · ') }),
  quickCreate: (subject) => api.post<Complaint>('/crm/complaints', { subject }),
});
