import type { LayoutNode, WorkspaceState } from '@constructive-workspace/core';

export type OutlineLine = {
  depth: number;
  id: string;
  // What the node is: a pane kind, 'row', 'column', 'tabs' or 'content'.
  label: string;
  focused: boolean;
};

function lines(
  node: LayoutNode | null,
  state: WorkspaceState,
  depth: number
): OutlineLine[] {
  if (!node) return [];
  const focused = node.id === state.focus;
  if (node.type === 'pane')
    return [{ depth, id: node.id, label: node.kind, focused }];
  if (node.type === 'split' || node.type === 'tabs')
    return [
      {
        depth,
        id: node.id,
        label: node.type === 'tabs' ? 'tabs' : node.direction,
        focused,
      },
      ...node.children.flatMap((child) => lines(child, state, depth + 1)),
    ];
  // The content node is where the frame shows the current layout.
  return [
    { depth, id: node.id, label: 'content', focused },
    ...lines(state.content, state, depth + 1),
  ];
}

// The whole workspace as indented lines: the frame, the content inside
// it, then the overlays.
export const outline = (state: WorkspaceState): OutlineLine[] => [
  ...lines(state.frame, state, 0),
  ...state.overlay.flatMap((pane) => lines(pane, state, 0)),
];
