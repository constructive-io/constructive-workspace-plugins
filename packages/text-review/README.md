# Text review

Domain-specific React components built **on** Constructive Blocks, not added to
the shared UI library. This package alone owns the `diff` dependency; hosts
provide `@constructive-io/ui`, React, semantic tokens and Tailwind CSS.

```tsx
import {
  TextDiff,
  SelectionToolbar,
} from '@constructive-workspace/text-review';
```

Exports word/sentence/line diff calculation and presentation, per-change review
callbacks, version lists, selection actions, context chips and proposal controls.
Pass a controlled `decisions` record (`TextChange.id` → `'keep' | 'discard'`) to
`TextDiff` to show the chosen action inline and expose each button's pressed state.
Hosts retain ownership of storage, inference, selection offsets and decisions.
Diff offsets use UTF-16, matching DOM/CodeMirror. Large unrelated diffs are bounded;
Unicode word boundaries, copied raw whitespace and final-newline markers survive.

Add the installed package to Tailwind v4's sources:

```css
@source "../node_modules/@constructive-workspace/text-review/src";
```

Other apps can consume this package without adopting the Drafts panes. To build
another domain-specific collection, create a sibling package importing Blocks
primitives in the same way. No Blocks registry or shared UI dependency changes
are needed.
