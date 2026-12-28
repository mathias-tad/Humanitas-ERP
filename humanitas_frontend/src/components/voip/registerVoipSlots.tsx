import React from 'react';
import { Phone } from 'lucide-react';
import { registerSlot } from '@/lib/moduleSlots';
import { Button } from '@/components/ui/button';
import { dispatchSoftphoneDial } from '@/hooks/useVoip';

const ClickToCallButton: React.FC<{
  phone: string;
  contactId?: string | null;
  sourceModel?: string;
  sourceId?: string;
  label?: string;
}> = ({ phone, contactId, sourceModel, sourceId, label }) => (
  <Button
    type="button"
    variant="ghost"
    size="icon-sm"
    aria-label={label ? `Call ${label}` : `Call ${phone}`}
    title={`Call ${phone}`}
    onClick={(e) => {
      e.stopPropagation();
      dispatchSoftphoneDial({ phone, contactId, sourceModel, sourceId });
    }}
  >
    <Phone className="h-3.5 w-3.5 text-primary" />
  </Button>
);

registerSlot('phone.actions', {
  id: 'voip.click_to_call',
  module: 'voip',
  permission: 'create_calls',
  label: 'Click to call',
  order: 10,
  Component: ClickToCallButton,
});
