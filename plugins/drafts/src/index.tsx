import {
  API_VERSION,
  arg,
  column,
  content,
  defineCommand,
  defineExtension,
  definePane,
  findPane,
  fixed,
  openPane,
  pane,
  panesIn,
  row,
  setTransient,
  tabs,
  updatePane,
} from '@constructive-workspace/core';
import { lazy } from 'react';

import { WritingPaneFrame } from './chrome.tsx';
import type { DraftReviewSession, DraftsSession } from './session.ts';
import type { DraftContext, DraftsService } from './shared.tsx';
export type { DraftAgent, DraftAgentRequest } from './agent.ts';
export { createDraftsAgent } from './agent.ts';
export { draftsAppChrome } from './chrome.tsx';
export type { DraftContext, DraftSelection, DraftsService } from './shared.tsx';
export * from './store.ts';

declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    drafts?: DraftsService;
  }
}
const Editor = lazy(() => import('./editor.tsx'));
const Library = lazy(() => import('./library.tsx'));
const Versions = lazy(() => import('./versions.tsx'));
const Compare = lazy(() => import('./compare.tsx'));
const Agent = lazy(() => import('./agent-pane.tsx'));
const Clips = lazy(() => import('./clips.tsx'));
const Topbar = lazy(() => import('./topbar.tsx'));
const docs = (store: { services: { drafts?: DraftsService } }) => {
  if (!store.services.drafts)
    throw new Error(
      'This workspace has not configured a Drafts document store.'
    );
  return store.services.drafts.documents;
};
export default defineExtension({
  id: 'drafts',
  apiVersion: API_VERSION,
  paneFrames: { drafts: WritingPaneFrame },
  panes: {
    library: definePane({
      frame: 'drafts',
      title: 'Library',
      targetable: false,
      Visual: Library,
    }),
    editor: definePane<DraftContext>({
      frame: 'drafts',
      title: 'Draft',
      initialContext: {},
      Visual: Editor,
    }),
    versions: definePane({
      frame: 'drafts',
      title: 'Versions',
      targetable: false,
      Visual: Versions,
    }),
    compare: definePane<DraftContext>({
      frame: 'drafts',
      title: 'Compare',
      initialContext: {},
      Visual: Compare,
    }),
    agent: definePane({
      frame: 'drafts',
      title: 'Writing partner',
      targetable: false,
      Visual: Agent,
    }),
    clips: definePane({
      title: 'Clips',
      frame: 'drafts',
      targetable: false,
      Visual: Clips,
    }),
    topbar: definePane({
      title: 'Drafts',
      frame: 'none',
      single: true,
      internal: true,
      Visual: Topbar,
    }),
  },
  frames: {
    app: {
      title: 'Drafts',
      build: () =>
        column(
          pane('drafts.topbar', { size: 'auto', locked: true }),
          content()
        ),
    },
  },
  layouts: {
    compact: {
      title: 'Write · compact',
      build: () =>
        tabs(
          pane('drafts.editor', { id: 'drafts-editor', closeable: false }),
          pane('drafts.library', { closeable: false }),
          pane('drafts.agent', {
            follow: { pane: 'drafts-editor' },
            closeable: false,
          }),
          pane('drafts.versions', {
            follow: { pane: 'drafts-editor' },
            closeable: false,
          }),
          pane('drafts.clips', {
            follow: { pane: 'drafts-editor' },
            closeable: false,
          })
        ),
    },
    compactReview: {
      title: 'Review · compact',
      build: () =>
        tabs(
          pane('drafts.compare', { closeable: false }),
          pane('drafts.versions', { closeable: false }),
          pane('drafts.library', { closeable: false })
        ),
    },
    write: {
      title: 'Write',
      build: () =>
        row(
          pane('drafts.library', { id: 'drafts-library', size: fixed(236) }),
          pane('drafts.editor', { id: 'drafts-editor' }),
          column(
            { id: 'drafts-inspector', size: fixed(340) },
            tabs(
              pane('drafts.agent', { follow: { pane: 'drafts-editor' } }),
              pane('drafts.versions', { follow: { pane: 'drafts-editor' } }),
              pane('drafts.clips', { follow: { pane: 'drafts-editor' } })
            )
          )
        ),
    },
    focus: {
      title: 'Focus',
      build: () => pane('drafts.editor', { id: 'drafts-editor' }),
    },
    review: {
      title: 'Review',
      build: () =>
        row(
          pane('drafts.library', { size: fixed(236) }),
          pane('drafts.compare', { id: 'drafts-compare' }),
          pane('drafts.versions', { size: fixed(284) })
        ),
    },
  },
  commands: {
    includeClip: defineCommand({
      title: 'Include a saved clip as context',
      internal: true,
      history: false,
      args: {
        document: arg.string(),
        clip: arg.string(),
        included: arg.boolean(),
      },
      run(store, { document, clip, included }) {
        const doc = docs(store).document(document);
        if (!doc || !doc.clips.some((value) => value.id === clip)) return;
        const session = store.getState().transient.drafts as
          DraftsSession | undefined;
        const ids = (session?.contextClips?.[document] ?? []).filter((value) =>
          doc.clips.some((saved) => saved.id === value)
        );
        setTransient(store, 'drafts', {
          ...session,
          contextClips: {
            ...session?.contextClips,
            [document]: included
              ? [...new Set([...ids, clip])]
              : ids.filter((value) => value !== clip),
          },
        });
      },
    }),
    reviewState: defineCommand({
      title: 'Remember pending review decisions',
      internal: true,
      history: false,
      args: { document: arg.string(), review: arg.json<DraftReviewSession>() },
      run(store, { document, review }) {
        if (!docs(store).document(document)) return;
        const session = store.getState().transient.drafts as
          DraftsSession | undefined;
        setTransient(store, 'drafts', {
          ...session,
          reviews: { ...session?.reviews, [document]: review },
        });
      },
    }),
    create: defineCommand({
      title: 'New draft',
      history: false,
      args: { title: arg.string().default('Untitled draft') },
      run(store, { title }) {
        const id = docs(store).create(title);
        store.run('drafts.open', { document: id });
      },
    }),
    remove: defineCommand({
      title: 'Delete draft',
      internal: true,
      history: false,
      args: { document: arg.string() },
      run(store, { document }) {
        const documents = docs(store);
        const previous = documents.getSnapshot().activeId;
        documents.remove(document);
        const active = documents.getSnapshot().activeId;
        // Deletion changes the active document without going through open.
        // Retarget affected panes and drop the deleted draft's version choices.
        store.update(
          (state) => {
            let next = state;
            for (const p of panesIn(state.content)) {
              if (
                (p.kind === 'drafts.compare' || p.kind === 'drafts.editor') &&
                (p.context.documentId ?? previous) === document
              )
                next = updatePane<DraftContext>(next, p.id, (current) => ({
                  ...current,
                  context: active ? { documentId: active } : {},
                }));
            }
            return next;
          },
          { history: false }
        );
      },
    }),
    open: defineCommand({
      title: 'Open draft',
      history: false,
      args: { document: arg.string() },
      run(store, { document }) {
        const previous = docs(store).getSnapshot().activeId;
        docs(store).open(document);
        // A review must never keep writing to a different document after a
        // library switch or branch. Reset its version choices with the draft.
        store.update((state) => {
          let next = state;
          for (const p of panesIn(state.content)) {
            if (
              p.kind === 'drafts.compare' &&
              (p.context.documentId ?? previous) !== document
            )
              next = updatePane<DraftContext>(next, p.id, (current) => ({
                ...current,
                context: { documentId: document },
              }));
          }
          return next;
        });
        const editors = panesIn(store.getState().content).filter(
          (p) => p.kind === 'drafts.editor'
        );
        if (!editors.length) {
          const comparison = panesIn(store.getState().content).find(
            (p) => p.kind === 'drafts.compare'
          );
          if (comparison) {
            // Review is comparison-first; Write is the editing surface.
            store.run('workspace.focus', { id: comparison.id });
            return;
          }
          openPane(store, 'drafts.editor', {
            id: 'drafts-editor',
            context: { documentId: document },
            direction: 'column',
          });
          return;
        }
        const target =
          editors.find((p) => p.id === store.getState().target) ?? editors[0]!;
        store.update((state) =>
          updatePane<DraftContext>(state, target.id, (p) => ({
            ...p,
            context: { documentId: document },
          }))
        );
        store.run('workspace.select', { id: target.id, items: [] });
        store.run('workspace.focus', { id: target.id });
      },
    }),
    selection: defineCommand({
      title: 'Select draft passage',
      history: false,
      args: { id: arg.string(), range: arg.string().optional() },
      run(store, { id, range }) {
        store.run('workspace.select', { id, items: range ? [range] : [] });
      },
    }),
    checkpoint: defineCommand({
      title: 'Save a writing checkpoint',
      history: false,
      run(store) {
        const id = docs(store).getSnapshot().activeId;
        if (id) docs(store).checkpoint(id, 'Saved checkpoint');
      },
    }),
    compare: defineCommand({
      title: 'Compare draft versions',
      history: false,
      args: {
        document: arg.string(),
        before: arg.string(),
        after: arg.string().default('working'),
      },
      run(store, args) {
        const context = {
          documentId: args.document,
          before: args.before,
          after: args.after,
        };
        const existing = panesIn(store.getState().content).find(
          (p) => p.kind === 'drafts.compare'
        );
        if (existing) {
          store.update((state) =>
            updatePane<DraftContext>(state, existing.id, (p) => ({
              ...p,
              context,
            }))
          );
          store.run('workspace.focus', { id: existing.id });
        } else {
          const editor = panesIn(store.getState().content).find(
            (p) => p.kind === 'drafts.editor'
          );
          if (editor) store.run('workspace.focus', { id: editor.id });
          openPane(store, 'drafts.compare', { context, direction: 'column' });
        }
      },
    }),
    ask: defineCommand({
      title: 'Ask about selected text',
      history: false,
      run(store) {
        const existing = panesIn(store.getState().content).find(
          (p) => p.kind === 'drafts.agent'
        );
        if (existing && findPane(store.getState(), existing.id))
          store.run('workspace.focus', { id: existing.id });
        else
          openPane(store, 'drafts.agent', {
            follow: 'active',
            direction: 'row',
          });
      },
    }),
  },
  keys: [
    { key: 'mod+s', command: 'drafts.checkpoint' },
    { key: 'mod+shift+n', command: 'drafts.create' },
  ],
});
