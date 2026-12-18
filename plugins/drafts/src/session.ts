import type {
  TextDiffView,
  TextGranularity,
  TextReviewDecision,
} from '@constructive-workspace/text-review';

export type DraftReviewSession = {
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

/** Never reuse offset-keyed decisions against different text. */
export function readReview(
  session: DraftsSession | undefined,
  document: string,
  before: string,
  after: string
): DraftReviewSession {
  const review = session?.reviews?.[document];
  return review?.before === before && review.after === after
    ? review
    : { before, after, view: 'inline', granularity: 'words', decisions: {} };
}
