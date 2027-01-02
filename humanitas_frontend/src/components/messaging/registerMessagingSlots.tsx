import React, { useState } from 'react';
import { CalendarClock, Phone, Video } from 'lucide-react';
import { registerSlot } from '@/lib/moduleSlots';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useOptionalMessaging } from '@/context/MessagingContext';
import { useOptionalCalls } from '@/context/CallContext';
import { ScheduleMeetingDialog } from './ScheduleMeetingDialog';

const RecordCallAndMeetingButtons: React.FC<{
  sourceModel: string;
  sourceId: string;
  label?: string;
}> = ({ sourceModel, sourceId, label }) => {
  const messaging = useOptionalMessaging();
  const calls = useOptionalCalls();
  const [callOpen, setCallOpen] = useState(false);
  const [meetingOpen, setMeetingOpen] = useState(false);

  const conversations = (messaging?.conversations ?? []).filter(
    (c) => c.type !== 'channel' && c.type !== 'broadcast',
  );

  return (
    <>
      {calls && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label ? `Call about ${label}` : 'Start a call about this record'}
          title="Start a call about this record"
          onClick={() => setCallOpen(true)}
        >
          <Phone className="h-3.5 w-3.5 text-primary" />
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label ? `Schedule meeting for ${label}` : 'Schedule meeting'}
        title="Schedule meeting"
        onClick={() => setMeetingOpen(true)}
      >
        <CalendarClock className="h-3.5 w-3.5 text-primary" />
      </Button>

      <Dialog open={callOpen} onOpenChange={setCallOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Start a call{label ? `: ${label}` : ''}</DialogTitle>
            <DialogDescription>
              Choose a conversation to call about this record. It will be logged to the record&apos;s timeline when finished.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-64 space-y-1.5 overflow-y-auto">
            {conversations.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">
                No direct or group chats available yet.
              </p>
            ) : (
              conversations.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                  <span className="truncate font-medium">{c.name || 'Direct Chat'}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Voice call ${c.name || 'chat'}`}
                      title="Voice call"
                      onClick={() => {
                        setCallOpen(false);
                        void calls?.startCall(c.id, 'audio', { sourceModel, sourceId });
                      }}
                    >
                      <Phone className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Video call ${c.name || 'chat'}`}
                      title="Video call"
                      onClick={() => {
                        setCallOpen(false);
                        void calls?.startCall(c.id, 'video', { sourceModel, sourceId });
                      }}
                    >
                      <Video className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <ScheduleMeetingDialog
        open={meetingOpen}
        onOpenChange={setMeetingOpen}
        defaultTitle={label ? `Meeting: ${label}` : ''}
        sourceModel={sourceModel}
        sourceId={sourceId}
      />
    </>
  );
};

registerSlot('record.actions', {
  id: 'messaging.record_call',
  module: 'messaging',
  permission: 'use_messaging',
  label: 'Call & schedule meeting',
  order: 20,
  Component: RecordCallAndMeetingButtons,
});
