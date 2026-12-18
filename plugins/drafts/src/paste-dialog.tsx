import { useState } from 'react';
import { Button } from '@constructive-io/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@constructive-io/ui/dialog';
import { Textarea } from '@constructive-io/ui/textarea';
export function PasteVersionDialog({
  open,
  onClose,
  onPaste,
}: {
  open: boolean;
  onClose(): void;
  onPaste(text: string): void;
}) {
  const [text, setText] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Bring another version.</DialogTitle>
          <DialogDescription>
            Paste a revision from anywhere. Your current writing becomes a
            checkpoint first.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label="New version text"
          placeholder="Paste your Markdown here…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="[&>textarea]:min-h-64 [&>textarea]:font-mono"
        />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!text.trim()}
            onClick={() => {
              onPaste(text);
              setText('');
              onClose();
            }}
          >
            Save as new version
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
