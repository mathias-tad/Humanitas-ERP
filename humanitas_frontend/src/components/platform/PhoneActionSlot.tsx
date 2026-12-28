import React from 'react';
import { useSlot } from '@/lib/moduleSlots';

interface PhoneActionSlotProps {
  phone?: string | null;
  contactId?: string | null;
  sourceModel?: string;
  sourceId?: string;
  label?: string;
}

/**
 * Generic phone action extension point (AGENTS.md rule 30).
 * Base modules (Contacts, CRM, Sales, Invoicing) render this without importing VoIP.
 */
export const PhoneActionSlot: React.FC<PhoneActionSlotProps> = ({
  phone,
  contactId,
  sourceModel,
  sourceId,
  label,
}) => {
  const value = phone?.trim();
  const entries = useSlot(
    'phone.actions',
    value ? { phone: value, contactId, sourceModel, sourceId, label } : undefined,
  );
  if (!value || entries.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1">
      {entries.map((entry) => {
        const Comp = entry.Component;
        return (
          <Comp
            key={entry.id}
            phone={value}
            contactId={contactId}
            sourceModel={sourceModel}
            sourceId={sourceId}
            label={label}
          />
        );
      })}
    </span>
  );
};
