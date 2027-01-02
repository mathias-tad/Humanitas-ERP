import React from 'react';
import { useSlot } from '@/lib/moduleSlots';

interface RecordActionSlotProps {
  sourceModel: string;
  sourceId: string;
  label?: string;
  phone?: string | null;
  contactId?: string | null;
}

/**
 * Generic record action extension point (AGENTS.md rule 30).
 * Base modules (Contacts, CRM, Recruitment, Projects) render this without importing Messaging.
 */
export const RecordActionSlot: React.FC<RecordActionSlotProps> = ({
  sourceModel,
  sourceId,
  label,
  phone,
  contactId,
}) => {
  const entries = useSlot('record.actions', {
    sourceModel,
    sourceId,
    label,
    phone,
    contactId,
  });
  if (!sourceId || entries.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {entries.map((entry) => {
        const Comp = entry.Component;
        return (
          <Comp
            key={entry.id}
            sourceModel={sourceModel}
            sourceId={sourceId}
            label={label}
            phone={phone}
            contactId={contactId}
          />
        );
      })}
    </span>
  );
};
