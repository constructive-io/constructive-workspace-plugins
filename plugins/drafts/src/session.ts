import type {
  TextDiffView,
  TextGranularity,
  TextReviewDecision,
} from '@constructive-workspace/text-review';

import type { DraftDocument } from './store.ts';

export type DraftReviewSession = {
  pinnedPair: boolean;
  beforeId: string;
  afterId: string;
  before: string;
  after: string;
  view: TextDiffView;
  granularity: TextGranularity;
  decisions: Record<string, TextReviewDecision>;
};
export type DraftsSession = {
  contextClips?: Record<string, string[]>;
  reviews?: Record<string, DraftReviewSession>;
};

/** Restore the comparison as well as its decisions, never against new text. */
export function readReview(
  session: DraftsSession | undefined,
  document: DraftDocument,
  context: { before?: string; after?: string } = {}
): DraftReviewSession {
  const review = session?.reviews?.[document.id];
  const pinnedPair = Boolean(
    context.before || context.after || review?.pinnedPair
  );
  const beforeId =
    document.versions.find(
      (v) =>
        v.id ===
        (context.before ?? (review?.pinnedPair ? review.beforeId : undefined))
    )?.id ??
    document.versions.at(-2)?.id ??
    document.head;
  const requestedAfter =
    context.after ?? (review?.pinnedPair ? review.afterId : undefined);
  const afterId =
    document.versions.find((v) => v.id === requestedAfter)?.id ?? 'working';
  const before = document.versions.find((v) => v.id === beforeId)?.text ?? '';
  const after =
    afterId === 'working'
      ? document.text
      : (document.versions.find((v) => v.id === afterId)?.text ?? '');
  return review?.beforeId === beforeId &&
    review.afterId === afterId &&
    review.before === before &&
    review.after === after
    ? review.pinnedPair === pinnedPair
      ? review
      : { ...review, pinnedPair }
    : {
        pinnedPair,
        beforeId,
        afterId,
        before,
        after,
        view: 'inline',
        granularity: 'words',
        decisions: {},
      };
}
