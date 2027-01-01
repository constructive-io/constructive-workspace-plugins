import { Button } from '@constructive-io/ui/button';
import { Textarea } from '@constructive-io/ui/textarea';
import { RiArrowUpLine, RiStopFill } from '@remixicon/react';
import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useState,
} from 'react';

import type { ChatState } from '../model.ts';

export function ChatComposer({
  status,
  onSend,
  onStop,
  controls,
  draftState,
}: {
  status: ChatState['status'];
  onSend(text: string): Promise<boolean>;
  onStop(): void;
  controls?: ReactNode;
  draftState?: [string, Dispatch<SetStateAction<string>>];
}) {
  const localDraft = useState('');
  const [draft, setDraft] = draftState ?? localDraft;
  async function send() {
    if (!draft.trim()) return;
    if (await onSend(draft))
      setDraft((current) => (current === draft ? '' : current));
  }
  const running = status !== 'idle';
  const action = running ? 'Queue message' : 'Send message';
  return (
    <form
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm focus-within:border-ring"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Textarea
        aria-label="Message Pi"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={
          running ? 'Queue a follow-up or steer Pi…' : 'Ask Pi anything…'
        }
        className="border-0 bg-transparent shadow-none has-focus-visible:ring-0 [&>textarea]:min-h-12 [&>textarea]:resize-none [&>textarea]:px-4 [&>textarea]:pt-3"
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            void send();
          }
        }}
      />
      <div className="flex items-center gap-2 px-3 pb-2.5">
        <div className="min-w-0 flex-1">{controls}</div>
        {running && (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            title="Stop"
            aria-label="Stop"
            disabled={status === 'stopping'}
            onClick={onStop}
          >
            <RiStopFill aria-hidden />
          </Button>
        )}
        <Button
          type="submit"
          size="icon-sm"
          title={action}
          aria-label={action}
          disabled={!draft.trim()}
        >
          <RiArrowUpLine aria-hidden />
        </Button>
      </div>
    </form>
  );
}
