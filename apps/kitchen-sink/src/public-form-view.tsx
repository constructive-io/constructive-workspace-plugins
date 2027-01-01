import type { FormPageContent } from '@constructive-forms/builder';
import { defaultBlockRegistry } from '@constructive-io/blocks-ui';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import type { FormsService } from '@constructive-workspace/forms';
import { DocumentRenderer } from 'blocks-renderer';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';

export function PublicFormView({
  service,
  slug,
  onBack,
}: {
  service: FormsService;
  slug: string;
  onBack: () => void;
}) {
  const [content, setContent] = useState<FormPageContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const loadPublished = service.adapter.loadPublishedFormPage;
    if (!loadPublished) {
      setContent(null);
      setLoading(false);
      return;
    }
    void loadPublished(slug)
      .then((loaded) => {
        if (active) {
          setContent(loaded);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setContent(null);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [service, slug]);

  return (
    <div className="min-h-full bg-muted/40 px-4 py-8 text-foreground">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Back to Workspace
          </Button>
          <Badge variant="outline">/forms/{slug}</Badge>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-xs">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading form…</p>
          ) : !content ? (
            <div className="space-y-2 py-8 text-center">
              <h1 className="text-lg font-semibold">Form not published</h1>
              <p className="text-sm text-muted-foreground">
                No published form exists at <code>/forms/{slug}</code> yet.
                Publish it from the Forms pane in the workspace first.
              </p>
            </div>
          ) : submitted ? (
            <div className="space-y-3 py-8 text-center">
              <h1 className="text-lg font-semibold">Response recorded</h1>
              <p className="text-sm text-muted-foreground">
                Submitted to {content.title} (kitchen-sink in-memory preview).
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSubmitted(false)}
              >
                Submit another response
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-semibold">{content.title}</h1>
              </div>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  setSubmitted(true);
                }}
              >
                <DocumentRenderer
                  document={content.document}
                  registry={defaultBlockRegistry}
                />
                <div className="flex justify-end pt-2">
                  <Button type="submit">Submit</Button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
